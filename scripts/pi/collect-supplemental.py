#!/usr/bin/env python3
"""One home collector; signed uploads contain public aircraft observations only."""
import argparse
import base64
import datetime as dt
import email.utils
import json
import math
import re
import socket
import subprocess
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

RETENTION = 600
ADSB_FI_INTERVAL = 30  # One full feeder snapshot; never one request per region/visitor.
HEX = re.compile(r"^[0-9a-f]{6}$", re.I)
LOOKUP_CANDIDATE = re.compile(r"^(BHL|HKS|NHZ|OHS|ULR|NOR|BNO|LTR|SRD|SRG|CGI|RESCUE|UKP|HLE|DOC|LIFE)", re.I)
USER_AGENT = "ChopperCheck supplemental collector (choppercheck.com)"


def number(value):
    if isinstance(value, bool):
        return None
    try:
        n = float(value)
        return n if math.isfinite(n) else None
    except (ValueError, TypeError):
        return None


def regional(lat, lon):
    return lat is not None and lon is not None and 49 <= lat <= 70 and -12 <= lon <= 20


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(value, separators=(",", ":")), encoding="utf-8")
    tmp.chmod(0o600)
    tmp.replace(path)


def read_json(path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def request_json(url, headers=None, data=None, max_bytes=32_000_000):
    req = urllib.request.Request(url, data=data, headers={"User-Agent": USER_AGENT, **(headers or {})})
    with urllib.request.urlopen(req, timeout=20) as response:
        body = response.read(max_bytes + 1)
        if len(body) > max_bytes:
            raise ValueError("Oversized JSON response")
        return json.loads(body), response.headers


def sbs_update(line, aircraft, now):
    """Identity/velocity messages must never refresh an earlier position's clock."""
    v = line.split(",")
    if len(v) < 22 or v[0] != "MSG" or not HEX.fullmatch(v[4]):
        return False
    h = v[4].lower()
    a = aircraft.setdefault(h, {"hex": h})
    a["_lastMessage"] = now
    if v[10].strip():
        a["flight"] = v[10].strip()[:16]
    try:
        stamp = dt.datetime.fromisoformat(v[6].replace("/", "-") + "T" + v[7]).replace(tzinfo=dt.timezone.utc).timestamp()
    except ValueError:
        return True
    if stamp > now + 5 or now - stamp > RETENTION:
        return True
    lat, lon = number(v[14]), number(v[15])
    if regional(lat, lon) and stamp >= a.get("observedAt", 0) / 1000:
        a.update(lat=lat, lon=lon, observedAt=stamp * 1000)
        # Altitude is part of this position report; an absent value stays unknown.
        a.pop("alt_baro", None)
        if v[21] in ("-1", "1"):
            a["alt_baro"] = "ground"
        elif number(v[11]) is not None:
            a["alt_baro"] = number(v[11])
    times = a.setdefault("_fieldTimes", {})
    for field, index in (("gs", 12), ("track", 13), ("baro_rate", 16)):
        value = number(v[index])
        if value is not None and stamp >= times.get(field, 0):
            a[field] = value
            times[field] = stamp
    if re.fullmatch(r"[0-7]{4}", v[17]):
        a["squawk"] = v[17]
    return True




def adsbfi_aircraft(data, now):
    """Snapshot now is milliseconds; seen_pos dates the position, never seen/contact."""
    stamp = number(data.get("now"))
    if stamp is None or stamp > (now + 5) * 1000 or now * 1000 - stamp > 90_000:
        raise ValueError("Invalid adsb.fi snapshot time")
    if not isinstance(data.get("ac"), list) or len(data["ac"]) > 100_000:
        raise ValueError("Invalid adsb.fi aircraft list")
    result = {}
    for raw in data["ac"]:
        if not isinstance(raw, dict) or not isinstance(raw.get("hex"), str) or not HEX.fullmatch(raw["hex"]):
            continue
        if raw.get("type") in ("adsb_icao_nt", "tisb_other") or raw.get("t") == "TWR" or raw.get("r") == "TWR" or \
                str(raw.get("category", "")).startswith("C"):
            continue
        lat, lon, age = number(raw.get("lat")), number(raw.get("lon")), number(raw.get("seen_pos"))
        if not regional(lat, lon) or age is None or age < 0:
            continue
        observed = stamp - age * 1000
        if observed > (now + 5) * 1000 or now * 1000 - observed > RETENTION * 1000:
            continue
        a = {"hex": raw["hex"].lower(), "lat": lat, "lon": lon, "observedAt": observed}
        for key in ("flight", "r", "t", "ownOp", "category", "squawk"):
            if isinstance(raw.get(key), str):
                a[key] = raw[key].strip()[:100 if key == "ownOp" else 16]
        for key in ("alt_baro", "alt_geom", "gs", "track", "baro_rate", "geom_rate"):
            value = number(raw.get(key))
            if value is not None:
                a[key] = value
        if raw.get("alt_baro") == "ground":
            a["alt_baro"] = "ground"
        prior = result.get(a["hex"])
        if prior is None or observed > prior["observedAt"]:
            result[a["hex"]] = a
    return stamp, result


def retry_after_seconds(value, now):
    delay = number(value)
    if delay is not None:
        return max(0, delay)
    try:
        return max(0, email.utils.parsedate_to_datetime(value).timestamp() - now)
    except (TypeError, ValueError, AttributeError, OverflowError):
        return 0



class RadixwaveBridge:
    """Execute only centrally leased jobs; the Worker owns the single durable budget."""
    PROVIDER = "radixwave"
    ORIGIN = "https://api.radixwave.com"
    MAX_BYTES = 350000
    MAX_RETRY_AFTER = 3600
    PATHS = {
        "/v1/usage",
        "/v1/aircraft?bbox=56.8,62.5,-5.5,6.5&limit=250",
        "/v1/aircraft?bbox=62,69,0.5,13.5&limit=250",
    }
    FIELDS = set("hex lat lon seen_pos flight r t category type squawk emergency ownOp alt_baro alt_geom gs track baro_rate geom_rate seen messages rssi ias tas mach wd ws oat tat roll mag_heading true_heading nav_qnh nav_altitude_mcp dbFlags".split())

    def __init__(self, config_dir, data_dir):
        self.key_path = config_dir / "radixwave-api-key"
        self.path = data_dir / (self.PROVIDER + "-bridge.json")
        self.state = read_json(self.path, {})
        if not isinstance(self.state, dict):
            self.state = {}
        self.lock = threading.Lock()
        self.running = False

    def configured(self):
        return self.key_path.is_file()

    def request_headers(self):
        if self.key_path.stat().st_mode & 0o077:
            raise ValueError("Private key permissions required")
        key = self.key_path.read_text(encoding="utf-8").strip()
        if not key.startswith("aw_live_") or len(key) > 300:
            raise ValueError("Invalid API key")
        return {"Authorization": "Bearer " + key}

    def pending_result(self):
        with self.lock:
            return self.state.get("result")

    def health(self):
        with self.lock:
            return {"status": self.state.get("status", "waiting for job" if self.configured() else "not configured"), "running": self.running,
                    "lastRequestAt": self.state.get("lastRequestAt"), "pendingResult": bool(self.state.get("result"))}

    def handle_reply(self, reply):
        with self.lock:
            pending = self.state.get("result")
            if pending and reply.get(self.PROVIDER + "AcknowledgedJobId") == pending.get("jobId"):
                self.state.pop("result", None)
                write_json(self.path, self.state)
            job = reply.get(self.PROVIDER + "Job")
            if not isinstance(job, dict) or self.running or self.state.get("result") or not self.configured():
                return
            if not self.valid_job(job):
                return
            self.running = True
        threading.Thread(target=self.run_job, args=(job,), daemon=True).start()

    def valid_job(self, job):
        expires = number(job.get("expiresAt"))
        return isinstance(job.get("id"), str) and re.fullmatch(r"[0-9a-f-]{36}", job["id"]) and \
            job.get("path") in self.PATHS and expires is not None and \
            expires >= (time.time() + 9) * 1000 and \
            expires <= (time.time() + 60) * 1000 and job["id"] not in self.state.get("seen", [])

    def safe_body(self, data, path):
        if not isinstance(data, dict):
            raise ValueError("Invalid API response")
        if path == "/v1/usage":
            usage = data.get("usage", {})
            limits = data.get("limits", {})
            return {"usage": {k: usage.get(k) for k in ("plan", "overage_billed", "units", "unit_quota")},
                    "limits": {"maximum_rest_aircraft": limits.get("maximum_rest_aircraft")},
                    "suspended": bool(data.get("suspended"))}
        if not isinstance(data.get("aircraft"), list) or len(data["aircraft"]) > 250:
            raise ValueError("Invalid aircraft list")
        return {"now": data.get("now"), "truncated": data.get("truncated") is True,
                "aircraft": [{k: v for k, v in a.items() if k in self.FIELDS and isinstance(v, (str, int, float))
                              and (not isinstance(v, str) or len(v) <= (100 if k == "ownOp" else 24))}
                             for a in data["aircraft"] if isinstance(a, dict)]}

    def run_job(self, job):
        try:
            with self.lock:
                if not self.valid_job(job) or not self.configured():
                    return
                last = number(self.state.get("lastRequestAt")) or 0
            if last > time.time() + 60:
                return
            delay = last + 1.1 - time.time()
            if delay > 0:
                time.sleep(delay)
            headers = self.request_headers()
            with self.lock:
                if not self.valid_job(job):
                    return
                self.state["seen"] = [*self.state.get("seen", []), job["id"]][-20:]
                self.state["lastRequestAt"] = time.time()
                write_json(self.path, self.state)  # Persist before the upstream request; never replay a lease.
            status, body, retry = 503, None, 60
            request = urllib.request.Request(self.ORIGIN + job["path"], headers={
                **headers, "Accept": "application/json", "User-Agent": USER_AGENT})
            try:
                with urllib.request.urlopen(request, timeout=8) as response:
                    raw = response.read(self.MAX_BYTES + 1)
                    if len(raw) > self.MAX_BYTES:
                        raise ValueError("Oversized API response")
                    data = json.loads(raw, parse_constant=lambda _: (_ for _ in ()).throw(ValueError("Nonfinite JSON")))
                    body, status = self.safe_body(data, job["path"]), response.status
            except urllib.error.HTTPError as error:
                status = error.code
                retry = min(self.MAX_RETRY_AFTER, retry_after_seconds(error.headers.get("Retry-After"), time.time()))
                error.close()
            except (OSError, ValueError, TypeError, AttributeError):
                pass
            with self.lock:
                self.state["result"] = {"jobId": job["id"], "status": status, "body": body, "retryAfter": retry}
                self.state["status"] = "ok" if status == 200 else "HTTP " + str(status)
                write_json(self.path, self.state)
        except (OSError, ValueError, TypeError, AttributeError):
            with self.lock:
                self.state["status"] = "Pi bridge unavailable"
        finally:
            with self.lock:
                self.running = False


class AirplanesBridge(RadixwaveBridge):
    """No API key. Only an authenticated central lease may query the existing feeder IP."""
    PROVIDER = "airplanes"
    ORIGIN = "https://api.airplanes.live"
    MAX_BYTES = 1500000
    MAX_RETRY_AFTER = float("inf")  # Preserve provider cooldowns even when they cross a UTC day.
    PATHS = {"/v2/point/58.7/-0.5/250", "/v2/point/54.2/-5.8/250",
             "/v2/point/51.2/-1.5/250", "/v2/point/65.4/7.5/250"}

    def configured(self):
        return subprocess.run(["systemctl", "is-active", "--quiet", "airplanes-feed.service"]).returncode == 0

    def request_headers(self):
        return {}

    def safe_body(self, data, path):
        if not isinstance(data, dict):
            raise ValueError("Invalid aircraft response")
        stamp, ac = adsbfi_aircraft(data, time.time())  # Same millisecond v2 schema; original position times.
        return {"collectedAt": stamp, "ac": list(ac.values())[:2000]}


class Collector:
    def __init__(self, config_dir, data_dir):
        self.config_dir, self.data_dir = config_dir, data_dir
        self.lock = threading.Lock()
        self.stop = threading.Event()
        self.feeds = {s: {"source": s, "collectedAt": 0, "aircraft": {}} for s in ("adsbhub", "adsb.fi")}
        self.metadata = read_json(data_dir / "metadata.json", {})
        self.adsbfi_budget = read_json(data_dir / "adsbfi-budget.json", {})
        self.last_upload = None
        self.radixwave = RadixwaveBridge(config_dir, data_dir)
        self.airplanes = AirplanesBridge(config_dir, data_dir)

    def read_sbs(self):
        while not self.stop.is_set():
            try:
                with socket.create_connection(("data.adsbhub.org", 5002), timeout=15) as stream:
                    stream.settimeout(30)
                    buf = b""
                    while not self.stop.is_set():
                        block = stream.recv(65536)
                        if not block:
                            break
                        buf += block
                        rows = buf.split(b"\n")
                        buf = rows.pop()
                        if len(buf) > 4096:
                            raise ValueError("Oversized SBS record")
                        now = time.time()
                        with self.lock:
                            feed = self.feeds["adsbhub"]
                            for row in rows:
                                if sbs_update(row.decode("ascii", errors="replace").strip(), feed["aircraft"], now):
                                    feed["collectedAt"] = now * 1000
                            if len(feed["aircraft"]) > 20000:
                                feed["aircraft"] = {h: a for h, a in feed["aircraft"].items() if now - a.get("_lastMessage", 0) < RETENTION}
            except (OSError, ValueError):
                pass
            self.stop.wait(20)


    def poll_adsbfi(self):
        """Reserve durably before any I/O; all failures and restarts retain the limit."""
        now = time.time()
        if now < self.adsbfi_budget.get("nextAt", 0):
            return
        self.adsbfi_budget["nextAt"] = now + ADSB_FI_INTERVAL
        write_json(self.data_dir / "adsbfi-budget.json", self.adsbfi_budget)
        try:
            if subprocess.run(["systemctl", "is-active", "--quiet", "adsbfi-feed.service"]).returncode:
                self.adsbfi_budget["status"] = "feeder inactive"
                return
            data, _ = request_json("https://opendata.adsb.fi/api/v2/snapshot")
            stamp, ac = adsbfi_aircraft(data, time.time())
            with self.lock:
                self.feeds["adsb.fi"] = {"source": "adsb.fi", "collectedAt": stamp, "aircraft": ac}
            self.adsbfi_budget["status"] = "ok"
        except urllib.error.HTTPError as e:
            self.adsbfi_budget["status"] = "HTTP " + str(e.code)
            delay = 900 if e.code in (400, 401, 403, 404) else 60 if e.code == 429 else ADSB_FI_INTERVAL
            self.adsbfi_budget["nextAt"] = max(self.adsbfi_budget["nextAt"], time.time() +
                max(delay, retry_after_seconds(e.headers.get("Retry-After"), time.time())))
        except (OSError, ValueError, TypeError, AttributeError):
            self.adsbfi_budget["status"] = "unavailable"
        finally:
            write_json(self.data_dir / "adsbfi-budget.json", self.adsbfi_budget)

    def read_adsbfi(self):
        while not self.stop.is_set():
            self.poll_adsbfi()
            self.stop.wait(max(1, min(30, self.adsbfi_budget.get("nextAt", 0) - time.time())))

    def enrich(self):
        """A callsign only selects a lookup; the returned aircraft type determines classification."""
        while not self.stop.is_set():
            now = time.time()
            with self.lock:
                candidates = [a.copy() for f in self.feeds.values() for a in f["aircraft"].values()
                              if "observedAt" in a and now - a["observedAt"] / 1000 < 60 and
                              LOOKUP_CANDIDATE.match(a.get("flight", "")) and
                              now - self.metadata.get(a["hex"], {}).get("at", 0) > 7 * 86400]
            if candidates:
                h = candidates[0]["hex"]
                value = {"at": now}
                try:
                    data, _ = request_json("https://api.adsbdb.com/v0/aircraft/" + h)
                    a = data.get("response", {}).get("aircraft", {})
                    if a.get("mode_s", "").lower() == h:
                        for field, source in (("r", "registration"), ("t", "icao_type"), ("ownOp", "registered_owner")):
                            if isinstance(a.get(source), str) and a[source]:
                                value[field] = a[source]
                except (OSError, ValueError, AttributeError):
                    # A failed lookup can retry tomorrow; it must not delay aircraft collection.
                    value["at"] = now - 6 * 86400
                with self.lock:
                    self.metadata[h] = value
                    self.metadata = {k: v for k, v in self.metadata.items() if now - v["at"] < 8 * 86400}
                    write_json(self.data_dir / "metadata.json", self.metadata)
            self.stop.wait(30)

    def payload(self):
        now = time.time()
        feeds = []
        with self.lock:
            for f in self.feeds.values():
                if f["source"] not in ("adsbhub", "adsb.fi"):
                    continue
                if not f["collectedAt"] or now - f["collectedAt"] / 1000 > RETENTION:
                    continue
                ac = []
                for a in f["aircraft"].values():
                    if "observedAt" not in a or now - a["observedAt"] / 1000 > RETENTION:
                        continue
                    raw = {k: v for k, v in a.items() if not k.startswith("_")}
                    for key, stamp in a.get("_fieldTimes", {}).items():
                        if now - stamp > 60 or abs(stamp - a["observedAt"] / 1000) > 30:
                            raw.pop(key, None)
                    for key in ("r", "t", "ownOp"):
                        value = self.metadata.get(a["hex"], {}).get(key)
                        if value and not raw.get(key):
                            raw[key] = value
                    ac.append(raw)
                feeds.append({"source": f["source"], "collectedAt": f["collectedAt"], "ac": ac[:2000],
                              **({"remainingCredits": f["remainingCredits"]} if "remainingCredits" in f else {})})
        result = self.radixwave.pending_result()
        airplanes_result = self.airplanes.pending_result()
        return {"version": 1, "sentAt": int(now * 1000), "feeds": feeds,
                **({"radixwaveResult": result} if result else {}),
                **({"airplanesResult": airplanes_result} if airplanes_result else {})}

    def encoded_payload(self):
        payload = self.payload()
        body = json.dumps(payload, separators=(",", ":"), allow_nan=False).encode()
        for key in ("airplanesResult", "radixwaveResult"):
            if len(body) > 750000 and payload.get(key):
                # Optional provider results must never prevent existing feeds from uploading.
                payload[key] = {"jobId": payload[key]["jobId"], "status": 503, "body": None}
                body = json.dumps(payload, separators=(",", ":"), allow_nan=False).encode()
        if len(body) > 750000:
            raise ValueError("Payload too large")
        return body

    def upload(self, endpoint):
        from cryptography.hazmat.primitives.serialization import load_pem_private_key
        body = self.encoded_payload()
        key = load_pem_private_key((self.config_dir / "ingest-key.pem").read_bytes(), None)
        signature = base64.b64encode(key.sign(body)).decode()
        reply, _ = request_json(endpoint, {"Content-Type": "application/json", "X-ChopperCheck-Signature": signature}, body)
        self.radixwave.handle_reply(reply)
        self.airplanes.handle_reply(reply)
        self.last_upload = time.time()

    def run(self, endpoint):
        for target in (self.read_sbs, self.read_adsbfi, self.enrich):
            threading.Thread(target=target, daemon=True).start()
        try:
            while not self.stop.wait(10):
                status = "ok"
                try:
                    self.upload(endpoint)
                except urllib.error.HTTPError as e:
                    status = "HTTP " + str(e.code)
                except (OSError, ValueError):
                    status = "upload unavailable"
                data = self.payload()
                write_json(self.data_dir / "collector-status.json", {"at": time.time(), "upload": status, "lastUploadAt": self.last_upload,
                           "sources": {f["source"]: {"aircraft": len(f["ac"]), "collectedAt": f["collectedAt"]} for f in data["feeds"]},
                           "disabledSources": ["opensky"], "adsbfiBudget": self.adsbfi_budget.copy(),
                           "radixwaveBridge": self.radixwave.health(), "airplanesBridge": self.airplanes.health()})
        finally:
            self.stop.set()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--endpoint", default="https://choppercheck-relay.one-mad-punk.workers.dev/api/ingest/supplemental")
    args = parser.parse_args()
    Collector(Path.home() / ".config/choppercheck-feeders", Path.home() / ".local/share/choppercheck-feeders").run(args.endpoint)
