#!/usr/bin/env python3
"""Private feeder registration, heartbeat and one-shot evaluation; no public relay."""
import argparse
import email.utils
import hashlib
import hmac
import json
import os
import socket
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

CONFIG = Path.home() / ".config/choppercheck-feeders/adsbiq"
PORTAL = "https://adsbiq.com"
USER_AGENT = "ChopperCheck feeder evaluation (choppercheck.com)"
MAX_RESPONSE = 3_000_000


def private_write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    path.parent.chmod(0o700)
    temp = path.with_suffix(path.suffix + ".tmp")
    fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as stream:
        os.fchmod(stream.fileno(), 0o600)
        stream.write(data)
    temp.replace(path)


def request_json(url, data=None):
    headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, headers=headers,
                                    data=json.dumps(data).encode() if data is not None else None)
    with urllib.request.urlopen(request, timeout=25) as response:
        raw = response.read(MAX_RESPONSE + 1)
        if len(raw) > MAX_RESPONSE:
            raise ValueError("Response exceeds evaluation bound")
        return json.loads(raw), response.headers


def identity():
    value = (CONFIG / "uuid").read_text(encoding="ascii").strip()
    if str(uuid.UUID(value)) != value:
        raise ValueError("Invalid saved feeder identity")
    return value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("init", "register", "heartbeat", "probe"))
    args = parser.parse_args()
    if args.action == "init":
        if not (CONFIG / "uuid").exists():
            private_write(CONFIG / "uuid", str(uuid.uuid4()) + "\n")
        identity()
        print("Private feeder identity ready")
    elif args.action == "register":
        # Zero is the official installer's unset-location sentinel. No GPS scan,
        # email, other providers' identifiers or hostname are sent by this setup.
        station = identity()
        result, _ = request_json(PORTAL + "/api/register", {
            "uuid": station, "name": "ChopperCheck", "lat": 0, "lng": 0, "alt": 0,
        })
        if not isinstance(result, dict) or result.get("status") != "ok" or result.get("uuid") != station:
            raise ValueError("Registration was not accepted")
        key = result.get("hmac_key")
        if not isinstance(key, str) or not key or not isinstance(result.get("api_token"), str) or not result["api_token"]:
            raise ValueError("Registration supplied incomplete credentials")
        private_write(CONFIG / "registration.json", json.dumps(result))
        print("Registration accepted; response stored privately")
    elif args.action == "heartbeat":
        station = identity()
        registration = json.loads((CONFIG / "registration.json").read_text(encoding="utf-8"))
        signature = hmac.new(registration["hmac_key"].encode(), station.encode(), hashlib.sha256).hexdigest()
        result, _ = request_json(PORTAL + "/api/v2/heartbeat", {
            "uuid": station, "hmac": signature,
        })
        if not isinstance(result, dict) or result.get("status") != "ok" or result.get("hmac_verified") is not True:
            raise ValueError("Heartbeat was not accepted")
        print("Heartbeat accepted")
    elif args.action == "probe":
        # One bounded IP-authenticated request, not a scheduled collector. The
        # provider must clarify public-cache permission before website integration.
        budget_path = CONFIG / "probe-budget.json"
        if budget_path.exists():
            next_at = json.loads(budget_path.read_text())["nextAt"]
            if time.time() < next_at:
                raise ValueError("Wait for the saved evaluation cooldown")
        private_write(budget_path, json.dumps({"nextAt": time.time() + 30}))
        try:
            result, headers = request_json("https://api.adsbiq.com/v2/lat/60/lon/-1/dist/250")
        except urllib.error.HTTPError as error:
            if error.code == 429:
                retry = error.headers.get("Retry-After", "")
                try:
                    next_at = time.time() + max(30, int(retry))
                except ValueError:
                    try:
                        next_at = email.utils.parsedate_to_datetime(retry).timestamp()
                    except (TypeError, ValueError, OverflowError):
                        next_at = time.time() + 3600
                private_write(budget_path, json.dumps({"nextAt": max(time.time() + 30, next_at)}))
            raise
        if not isinstance(result, dict) or not isinstance(result.get("ac"), list):
            raise ValueError("Unexpected aircraft response")
        private_write(CONFIG / "evaluation.json", json.dumps({"checkedAt": time.time(), "response": result}))
        print(json.dumps({"status": "ok", "aircraftCount": len(result["ac"]),
                          "snapshotTime": result.get("now"),
                          "quotaHeaders": {k: v for k, v in headers.items() if any(
                              term in k.lower() for term in ("rate-limit", "ratelimit", "retry-after", "budget", "tier"))}}))


if __name__ == "__main__":
    os.umask(0o077)
    try:
        main()
    except urllib.error.HTTPError as error:
        # Never log response bodies or credential-bearing URLs.
        print(f"ADSB IQ request failed: HTTP {error.code}; Retry-After={error.headers.get('Retry-After', 'absent')}", file=sys.stderr)
        sys.exit(1)
    except (OSError, ValueError, KeyError, TypeError, socket.timeout):
        print("ADSB IQ setup/evaluation failed; private state retained for inspection", file=sys.stderr)
        sys.exit(1)
