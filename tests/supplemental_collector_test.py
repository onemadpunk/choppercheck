import datetime as dt
import importlib.util
import tempfile
import unittest
import urllib.error
from unittest.mock import patch, Mock
from pathlib import Path

spec = importlib.util.spec_from_file_location("collector", Path(__file__).parents[1] / "scripts/pi/collect-supplemental.py")
collector = importlib.util.module_from_spec(spec)
spec.loader.exec_module(collector)
NOW = 1_800_000_000


def sbs(stamp, **fields):
    when = dt.datetime.fromtimestamp(stamp, dt.timezone.utc)
    v = [""] * 22
    v[0], v[1], v[4] = "MSG", "3", "407abc"
    v[6], v[7] = when.strftime("%Y/%m/%d"), when.strftime("%H:%M:%S.000")
    for k, value in fields.items():
        v[int(k[1:])] = str(value)
    return ",".join(v)


class NormalisationTests(unittest.TestCase):
    def test_adsbfi_preserves_millisecond_snapshot_and_position_age(self):
        raw = {"hex": "407ABC", "lat": 60, "lon": -1, "seen_pos": 90, "seen": 0,
               "flight": "HKS100 ", "t": "S92", "gs": None, "alt_baro": "ground"}
        stamp, ac = collector.adsbfi_aircraft({"now": (NOW - 5) * 1000, "ac": [raw]}, NOW)
        self.assertEqual(stamp, (NOW - 5) * 1000)
        self.assertEqual(ac["407abc"]["observedAt"], (NOW - 95) * 1000)
        self.assertNotIn("gs", ac["407abc"])
        self.assertEqual(ac["407abc"]["alt_baro"], "ground")
        for invalid in ({"seen_pos": None}, {"seen_pos": -1}, {"hex": "~407abc"}, {"lat": 20}, {"seen_pos": 601},
                        {"type": "adsb_icao_nt"}, {"category": "C1"}, {"t": "TWR"}):
            self.assertEqual(collector.adsbfi_aircraft({"now": NOW * 1000, "ac": [{**raw, **invalid}]}, NOW)[1], {})
        for invalid_stamp in (NOW, (NOW - 91) * 1000, (NOW + 6) * 1000, None):
            with self.assertRaises(ValueError):
                collector.adsbfi_aircraft({"now": invalid_stamp, "ac": [raw]}, NOW)

    def test_adsbfi_budget_is_reserved_before_request_and_survives_restart(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            c = collector.Collector(root, root)
            def answer(*args, **kwargs):
                self.assertEqual(collector.read_json(root / "adsbfi-budget.json", {})["nextAt"], NOW + 30)
                return {"now": NOW * 1000, "ac": []}, {}
            with patch.object(collector.time, "time", return_value=NOW), \
                 patch.object(collector.subprocess, "run", return_value=Mock(returncode=0)), \
                 patch.object(collector, "request_json", side_effect=answer) as request:
                c.poll_adsbfi()
                collector.Collector(root, root).poll_adsbfi()
                self.assertEqual(request.call_count, 1)

    def test_adsbfi_honours_retry_after_and_backs_off_refused_access(self):
        for code, retry, expected in ((429, "180", 180), (403, None, 900),
            (429, dt.datetime.fromtimestamp(NOW + 240, dt.timezone.utc).strftime("%a, %d %b %Y %H:%M:%S GMT"), 240)):
            with self.subTest(code=code, retry=retry), tempfile.TemporaryDirectory() as folder:
                root = Path(folder)
                c = collector.Collector(root, root)
                error = urllib.error.HTTPError("https://provider", code, "limited", {"Retry-After": retry}, None)
                with patch.object(collector.time, "time", return_value=NOW), \
                     patch.object(collector.subprocess, "run", return_value=Mock(returncode=0)), \
                     patch.object(collector, "request_json", side_effect=error):
                    c.poll_adsbfi()
                self.assertEqual(collector.Collector(root, root).adsbfi_budget["nextAt"], NOW + expected)
                self.assertEqual(c.feeds["adsb.fi"]["collectedAt"], 0)

    def test_identity_and_velocity_cannot_refresh_a_position(self):
        aircraft = {}
        collector.sbs_update(sbs(NOW - 90, f14=60, f15=-1, f11=2000), aircraft, NOW)
        collector.sbs_update(sbs(NOW, f10="HKS100", f12=130, f13=90), aircraft, NOW)
        self.assertEqual(aircraft["407abc"]["observedAt"], (NOW - 90) * 1000)
        self.assertEqual(aircraft["407abc"]["flight"], "HKS100")
        with tempfile.TemporaryDirectory() as folder:
            c = collector.Collector(Path(folder), Path(folder))
            c.feeds["adsbhub"].update(collectedAt=NOW * 1000, aircraft=aircraft)
            from unittest.mock import patch
            with patch.object(collector.time, "time", return_value=NOW):
                position = c.payload()["feeds"][0]["ac"][0]
            self.assertNotIn("gs", position)  # New velocity does not belong to the old position.

    def test_invalid_hex_and_absent_position_time_are_not_live_aircraft(self):
        aircraft = {}
        self.assertFalse(collector.sbs_update(sbs(NOW).replace("407abc", "1"), aircraft, NOW))
        self.assertEqual(aircraft, {})
        row = ["407abc", "HKS100", "UK", None, NOW, -1, 60, None, False, None, None, None, None, None, None, False, 0, 0]
        self.assertEqual(collector.opensky_aircraft({"states": [row]}, NOW), {})

    def test_opensky_uses_position_time_and_correct_units_without_filling_nulls(self):
        row = ["407abc", "HKS100 ", "UK", NOW - 90, NOW, -1, 60, 1000, False, 100, 90, 1, None, None, "7000", False, 0, 8]
        aircraft = collector.opensky_aircraft({"states": [row]}, NOW)["407abc"]
        self.assertEqual(aircraft["observedAt"], (NOW - 90) * 1000)
        self.assertAlmostEqual(aircraft["alt_baro"], 3280.839895)
        self.assertAlmostEqual(aircraft["gs"], 194.3844492)
        self.assertNotIn("alt_geom", aircraft)
        self.assertEqual(aircraft["category"], "A7")

    def test_budget_survives_process_restart(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            collector.write_json(root / "opensky-budget.json", {"nextAt": NOW + 120, "remainingCredits": 3996})
            c = collector.Collector(root, root)
            self.assertEqual(c.budget["nextAt"], NOW + 120)
            self.assertEqual(c.budget["remainingCredits"], 3996)

    def test_norwegian_candidate_gets_lookup_type_and_is_not_classified_by_callsign(self):
        from unittest.mock import patch
        for fields in ({"icao_type": "S92", "registration": "G-TEST"}, {}):
            with self.subTest(fields=fields), tempfile.TemporaryDirectory() as folder:
                c = collector.Collector(Path(folder), Path(folder))
                c.feeds["opensky"].update(collectedAt=NOW * 1000, aircraft={"407abc": {
                    "hex": "407abc", "flight": "NOR248", "lat": 60, "lon": 1, "observedAt": NOW * 1000}})
                answer = {"response": {"aircraft": {"mode_s": "407ABC", **fields}}}
                with patch.object(collector, "request_json", return_value=(answer, {})), \
                     patch.object(collector.time, "time", return_value=NOW), \
                     patch.object(c.stop, "wait", side_effect=lambda _: c.stop.set()):
                    c.enrich()
                    position = c.payload()["feeds"][0]["ac"][0]
                self.assertEqual(position.get("t"), fields.get("icao_type"))
                self.assertNotIn("category", position)


if __name__ == "__main__":
    unittest.main()
