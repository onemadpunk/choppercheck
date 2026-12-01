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
import urllib.parse
import urllib.request
from pathlib import Path

RETENTION = 600
OPEN_SKY_INTERVAL = 120  # Four credits/query: <= 2,880/day, leaving standard-tier headroom.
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


def opensky_aircraft(data, now):
    result = {}
    for v in data.get("states") or []:
        if len(v) < 17 or not isinstance(v[0], str) or not HEX.fullmatch(v[0]):
            continue
        lat, lon, stamp = number(v[6]), number(v[5]), number(v[3])
        if not regional(lat, lon) or stamp is None or stamp > now + 5 or now - stamp > RETENTION:
            continue
        a = {"hex": v[0].lower(), "lat": lat, "lon": lon, "observedAt": stamp * 1000}
        if isinstance(v[1], str) and v[1].strip():
            a["flight"] = v[1].strip()[:16]
        # Unit conversions; nulls do not become zero. last_contact never dates a position.
        for field, index, factor in (("alt_baro", 7, 3.280839895), ("alt_geom", 13, 3.280839895),
                                     ("gs", 9, 1.943844492), ("track", 10, 1), ("geom_rate", 11, 196.8503937)):
            value = number(v[index])
            if value is not None:
                a[field] = value * factor
        if v[8] is True:
            a["alt_baro"] = "ground"
        if len(v) > 17 and v[17] == 8:
            a["category"] = "A7"
        if isinstance(v[14], str) and re.fullmatch(r"[0-7]{4}", v[14]):
            a["squawk"] = v[14]
        result[a["hex"]] = a
    return result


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


class Collector:
    def __init__(self, config_dir, data_dir):
        self.config_dir, self.data_dir = config_dir, data_dir
        self.lock = threading.Lock()
        self.stop = threading.Event()
        self.feeds = {s: {"source": s, "collectedAt": 0, "aircraft": {}} for s in ("adsbhub", "opensky", "adsb.fi")}
        self.metadata = read_json(data_dir / "metadata.json", {})
        self.budget = read_json(data_dir / "opensky-budget.json", {})
        self.adsbfi_budget = read_json(data_dir / "adsbfi-budget.json", {})
        self.token, self.token_until = None, 0
        self.last_upload = None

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

    def read_opensky(self):
        while not self.stop.is_set():
            now = time.time()
            wait = self.budget.get("nextAt", 0) - now
            if wait > 0:
                self.stop.wait(min(wait, 30))
                continue
            # Reserve before the request so restarting this process cannot reset the budget.
            self.budget["nextAt"] = now + OPEN_SKY_INTERVAL
            write_json(self.data_dir / "opensky-budget.json", self.budget)
            try:
                if subprocess.run(["systemctl", "is-active", "--quiet", "opensky-feeder.service"]).returncode:
                    continue
                if not self.token or time.time() >= self.token_until:
                    credential = read_json(self.config_dir / "opensky-credentials.json", {})
                    body = urllib.parse.urlencode({"grant_type": "client_credentials", "client_id": credential["clientId"],
                                                   "client_secret": credential["clientSecret"]}).encode()
                    token, _ = request_json("https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token",
                                            {"Content-Type": "application/x-www-form-urlencoded"}, body)
                    self.token, self.token_until = token["access_token"], time.time() + token.get("expires_in", 1800) - 60
                data, headers = request_json("https://opensky-network.org/api/states/all?lamin=49&lomin=-12&lamax=70&lomax=20&extended=1",
                                             {"Authorization": "Bearer " + self.token})
                now = time.time()
                stamp = number(data.get("time"))
                if stamp is None or abs(now - stamp) > 30:
                    raise ValueError("Old OpenSky snapshot")
                ac = opensky_aircraft(data, now)
                remaining = number(headers.get("X-Rate-Limit-Remaining"))
                if remaining is not None:
                    self.budget["remainingCredits"] = remaining
                    if remaining < 4:
                        self.budget["nextAt"] = (math.floor(now / 86400) + 1) * 86400 + 60
                    write_json(self.data_dir / "opensky-budget.json", self.budget)
                with self.lock:
                    self.feeds["opensky"] = {"source": "opensky", "collectedAt": stamp * 1000, "aircraft": ac,
                                             **({"remainingCredits": remaining} if remaining is not None else {})}
            except urllib.error.HTTPError as e:
                if e.code == 401:
                    self.token = None
                if e.code == 429:
                    retry = number(e.headers.get("X-Rate-Limit-Retry-After-Seconds"))
                    tomorrow = (math.floor(time.time() / 86400) + 1) * 86400 + 60
                    self.budget["nextAt"] = max(self.budget["nextAt"], time.time() + retry if retry is not None else tomorrow)
                    write_json(self.data_dir / "opensky-budget.json", self.budget)
            except (OSError, ValueError, KeyError):
                pass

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
        return {"version": 1, "sentAt": int(now * 1000), "feeds": feeds}

    def upload(self, endpoint):
        from cryptography.hazmat.primitives.serialization import load_pem_private_key
        body = json.dumps(self.payload(), separators=(",", ":"), allow_nan=False).encode()
        if len(body) > 750000:
            raise ValueError("Payload too large")
        key = load_pem_private_key((self.config_dir / "ingest-key.pem").read_bytes(), None)
        signature = base64.b64encode(key.sign(body)).decode()
        request_json(endpoint, {"Content-Type": "application/json", "X-ChopperCheck-Signature": signature}, body)
        self.last_upload = time.time()

    def run(self, endpoint):
        for target in (self.read_sbs, self.read_opensky, self.read_adsbfi, self.enrich):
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
                           "openskyBudget": self.budget.copy(), "adsbfiBudget": self.adsbfi_budget.copy()})
        finally:
            self.stop.set()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--endpoint", default="https://choppercheck-relay.one-mad-punk.workers.dev/api/ingest/supplemental")
    args = parser.parse_args()
    Collector(Path.home() / ".config/choppercheck-feeders", Path.home() / ".local/share/choppercheck-feeders").run(args.endpoint)
