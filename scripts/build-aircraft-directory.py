"""Build static, attributed aircraft identity shards. Standard library only; no photo downloads."""
import argparse
import hashlib
import io
import json
import re
import urllib.request
import zipfile
from datetime import datetime, timezone, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = "https://github.com/Mictronics/aircraft-database"
HEX = re.compile(r"^[0-9A-F]{6}$")
APPROVED_LICENSE_SHA256 = "11a6d83734845ad09d809667aa219857a5b985b28c258a2eebf5677668a6bd3b"


def compact_rows(rows):
    shards = {}
    for raw_hex, value in rows.items():
        aircraft_hex = raw_hex.upper()
        if not HEX.fullmatch(aircraft_hex) or not isinstance(value, dict):
            continue
        # Reference identities only. No flight/position, private owner addresses or photo URLs.
        fields = [value.get("r"), value.get("t"), value.get("d")]
        fields = [v.strip()[:160] if isinstance(v, str) else "" for v in fields]
        if not fields[0] and not fields[1]:
            continue
        shards.setdefault(aircraft_hex[:3], {})[aircraft_hex[3:]] = fields
    return shards


def get_bytes(url):
    request = urllib.request.Request(url, headers={"User-Agent": "ChopperCheck aircraft directory (choppercheck.com)"})
    with urllib.request.urlopen(request, timeout=45) as response:
        data = response.read(12_000_001)
        if len(data) > 12_000_000:
            raise ValueError("Aircraft export exceeded the download size limit")
        return data


def build(output, refresh=False):
    output = output.resolve()
    expected = (ROOT / "public" / "aircraft-directory").resolve()
    if output != expected:
        raise ValueError("Output must be this workspace's public/aircraft-directory")
    now = datetime.now(timezone.utc)
    manifest_path = output / "manifest.json"
    if not refresh and manifest_path.exists():
        existing = json.loads(manifest_path.read_text(encoding="utf-8"))
        fetched = datetime.fromisoformat(existing["fetchedAt"].replace("Z", "+00:00"))
        shard_root = output / existing["source"]["revision"]
        licence_path = output / "LICENSE.txt"
        if (timedelta(0) <= now - fetched < timedelta(days=7)
                and existing.get("schemaVersion") == 1
                and re.fullmatch(r"[a-f0-9]{40}", existing["source"]["revision"])
                and existing.get("recordCount", 0) >= 100_000
                and licence_path.is_file()
                and hashlib.sha256(licence_path.read_text(encoding="utf-8").replace("\r\n", "\n").encode("utf-8")).hexdigest() == APPROVED_LICENSE_SHA256
                and all(re.fullmatch(r"[A-F0-9]{3}", prefix) for prefix in existing["shards"])
                and all((shard_root / (prefix + ".json")).is_file() for prefix in existing["shards"])):
            print(f"Aircraft directory: reusing {existing['recordCount']} identities ({existing['source']['revision'][:12]})")
            return
    commit = json.loads(get_bytes("https://api.github.com/repos/Mictronics/aircraft-database/commits/main"))
    revision = commit["sha"]
    if not re.fullmatch(r"[0-9a-f]{40}", revision):
        raise ValueError("Invalid upstream commit")
    archive_bytes = get_bytes(f"https://raw.githubusercontent.com/Mictronics/aircraft-database/{revision}/indexedDB_old.zip")
    with zipfile.ZipFile(io.BytesIO(archive_bytes)) as archive:
        if archive.getinfo("aircrafts.json").file_size > 100_000_000:
            raise ValueError("Aircraft export exceeded the uncompressed size limit")
        license_text = archive.read("LICENSE").decode("utf-8")
        license_hash = hashlib.sha256(license_text.replace("\r\n", "\n").encode("utf-8")).hexdigest()
        if license_hash != APPROVED_LICENSE_SHA256:
            raise ValueError("Upstream licence changed; review it before publishing")
        shards = compact_rows(json.loads(archive.read("aircrafts.json")))
    count = sum(len(rows) for rows in shards.values())
    if count < 100_000:
        raise ValueError("Unexpectedly small aircraft export; keeping the previous deployment")
    shard_root = output / revision
    shard_root.mkdir(parents=True, exist_ok=True)
    for prefix, rows in sorted(shards.items()):
        (shard_root / (prefix + ".json")).write_text(json.dumps(rows, separators=(",", ":"), sort_keys=True), encoding="utf-8")
    (output / "LICENSE.txt").write_text(license_text, encoding="utf-8")
    manifest = {"schemaVersion": 1, "fetchedAt": now.isoformat(), "recordCount": count,
                "source": {"label": "Mictronics aircraft database", "url": SOURCE, "revision": revision,
                           "updatedAt": commit["commit"]["committer"]["date"], "license": "ODC-By 1.0"},
                "archiveSha256": hashlib.sha256(archive_bytes).hexdigest(), "shards": sorted(shards)}
    # Publish the manifest only after all its versioned shards are present.
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Aircraft directory: {count} identities in {len(shards)} static shards; source {revision}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--refresh", action="store_true")
    args = parser.parse_args()
    build(ROOT / "public" / "aircraft-directory", args.refresh)
