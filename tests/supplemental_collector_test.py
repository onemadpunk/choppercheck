import json
import datetime as dt
import importlib.util
import tempfile
import unittest
import urllib.error
from unittest.mock import patch, Mock, MagicMock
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
    def test_disabled_opensky_cannot_enter_upload_but_other_sources_remain(self):
        with tempfile.TemporaryDirectory() as folder:
            c = collector.Collector(Path(folder), Path(folder))
            self.assertNotIn('opensky', c.feeds)
            for source in ('adsbhub', 'adsb.fi', 'opensky'):
                c.feeds[source] = {'source': source, 'collectedAt': NOW * 1000,
                                  'aircraft': {'407abc': {'hex': '407abc', 'lat': 60, 'lon': -1,
                                                         'observedAt': NOW * 1000}}}
            with patch.object(collector.time, 'time', return_value=NOW):
                data = c.payload()
            self.assertEqual([f['source'] for f in data['feeds']], ['adsbhub', 'adsb.fi'])
            self.assertTrue(all(len(f['ac']) == 1 for f in data['feeds']))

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



    def test_norwegian_candidate_gets_lookup_type_and_is_not_classified_by_callsign(self):
        from unittest.mock import patch
        for fields in ({"icao_type": "S92", "registration": "G-TEST"}, {}):
            with self.subTest(fields=fields), tempfile.TemporaryDirectory() as folder:
                c = collector.Collector(Path(folder), Path(folder))
                c.feeds["adsbhub"].update(collectedAt=NOW * 1000, aircraft={"407abc": {
                    "hex": "407abc", "flight": "NOR248", "lat": 60, "lon": 1, "observedAt": NOW * 1000}})
                answer = {"response": {"aircraft": {"mode_s": "407ABC", **fields}}}
                with patch.object(collector, "request_json", return_value=(answer, {})), \
                     patch.object(collector.time, "time", return_value=NOW), \
                     patch.object(c.stop, "wait", side_effect=lambda _: c.stop.set()):
                    c.enrich()
                    position = c.payload()["feeds"][0]["ac"][0]
                self.assertEqual(position.get("t"), fields.get("icao_type"))
                self.assertNotIn("category", position)


class RadixwaveBridgeTests(unittest.TestCase):
    def bridge(self, root):
        key = root / "radixwave-api-key"
        key.write_text("aw_live_test_key", encoding="utf-8")
        key.chmod(0o600)
        bridge = collector.RadixwaveBridge(root, root)
        # Model POSIX permissions on Windows too; the installed Pi is checked separately.
        bridge.key_path = Mock(wraps=key)
        bridge.key_path.stat.return_value = Mock(st_mode=0o100600)
        return bridge

    def job(self, path="/v1/usage", **more):
        return {"id": "00000000-0000-0000-0000-000000000001", "path": path,
                "expiresAt": (NOW + 45) * 1000, **more}

    def response(self, data):
        response = MagicMock()
        response.status = 200
        response.read.return_value = json.dumps(data).encode()
        response.__enter__.return_value = response
        return response

    def test_executes_lease_once_survives_restart_and_never_serializes_credential(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            bridge = self.bridge(root)
            usage = {"usage": {"plan": "free", "units": 6, "unit_quota": 25000, "overage_billed": False},
                     "limits": {"maximum_rest_aircraft": 250}, "unrelated": "aw_live_test_key"}
            with patch.object(collector.time, "time", return_value=NOW), \
                 patch.object(collector.urllib.request, "urlopen", return_value=self.response(usage)) as fetch:
                bridge.run_job(self.job())
                self.assertEqual(fetch.call_count, 1)
                self.assertEqual(fetch.call_args.args[0].get_header("Authorization"), "Bearer aw_live_test_key")
                restarted = self.bridge(root)
                restarted.run_job(self.job())
                self.assertEqual(fetch.call_count, 1)
                self.assertEqual(restarted.pending_result()["body"]["usage"]["plan"], "free")
                restarted.handle_reply({"radixwaveAcknowledgedJobId": self.job()["id"]})
                restarted.run_job(self.job())
                self.assertEqual(fetch.call_count, 1)
            self.assertNotIn("aw_live_test_key", (root / "radixwave-bridge.json").read_text())

    def test_only_fixed_paths_and_recent_jobs_can_spend(self):
        with tempfile.TemporaryDirectory() as folder:
            bridge = self.bridge(Path(folder))
            with patch.object(collector.time, "time", return_value=NOW), \
                 patch.object(collector.urllib.request, "urlopen") as fetch:
                for job in [self.job("https://evil.example/"), self.job("/v1/aircraft?limit=10000"),
                            self.job(expiresAt=(NOW - 1) * 1000), self.job(expiresAt=(NOW + 500) * 1000)]:
                    bridge.run_job(job)
                fetch.assert_not_called()

    def test_private_key_permissions_and_failed_durable_write_block_requests(self):
        with tempfile.TemporaryDirectory() as folder:
            bridge = self.bridge(Path(folder))
            with patch.object(collector.time, "time", return_value=NOW), \
                 patch.object(collector.urllib.request, "urlopen") as fetch:
                bridge.key_path.stat.return_value.st_mode = 0o100644
                bridge.run_job(self.job())
                fetch.assert_not_called()
                bridge.key_path.stat.return_value.st_mode = 0o100600
                with patch.object(collector, "write_json", side_effect=OSError("disk full")):
                    bridge.run_job(self.job())
                fetch.assert_not_called()

    def test_request_spacing_survives_restart_and_refusals_do_not_copy_provider_body(self):
        with tempfile.TemporaryDirectory() as folder:
            bridge = self.bridge(Path(folder))
            bridge.state["lastRequestAt"] = NOW - 0.2
            error = urllib.error.HTTPError("https://api.radixwave.com", 429, "private token", {"Retry-After": "120"}, None)
            with patch.object(collector.time, "time", return_value=NOW), \
                 patch.object(collector.time, "sleep") as sleep, \
                 patch.object(collector.urllib.request, "urlopen", side_effect=error):
                bridge.run_job(self.job())
            self.assertGreater(sleep.call_args.args[0], 0.8)
            result = bridge.pending_result()
            self.assertEqual(result["status"], 429)
            self.assertEqual(result["retryAfter"], 120)
            self.assertIsNone(result["body"])
            self.assertNotIn("private token", json.dumps(bridge.state))

    def test_aircraft_timestamp_and_ground_label_are_preserved_and_extra_fields_are_dropped(self):
        with tempfile.TemporaryDirectory() as folder:
            bridge = self.bridge(Path(folder))
            response = {"now": NOW * 1000 - 5000, "aircraft": [{"hex": "407abc", "lat": 60, "lon": -1,
                        "seen_pos": 4, "alt_baro": "ground", "t": "S92", "unrelated": "private"}]}
            with patch.object(collector.time, "time", return_value=NOW), \
                 patch.object(collector.urllib.request, "urlopen", return_value=self.response(response)):
                bridge.run_job(self.job("/v1/aircraft?bbox=56.8,62.5,-5.5,6.5&limit=250"))
            body = bridge.pending_result()["body"]
            self.assertEqual(body["now"], NOW * 1000 - 5000)
            self.assertEqual(body["aircraft"][0]["seen_pos"], 4)
            self.assertEqual(body["aircraft"][0]["alt_baro"], "ground")
            self.assertNotIn("unrelated", body["aircraft"][0])

    def test_result_joins_existing_signed_envelope_without_becoming_a_supplemental_source(self):
        with tempfile.TemporaryDirectory() as folder:
            c = collector.Collector(Path(folder), Path(folder))
            c.radixwave.state["result"] = {"jobId": self.job()["id"], "status": 200, "body": {"now": NOW, "aircraft": []}}
            payload = c.payload()
            self.assertEqual(payload["radixwaveResult"]["jobId"], self.job()["id"])
            self.assertEqual(payload["feeds"], [])

    def test_oversized_optional_result_cannot_block_existing_feed_uploads(self):
        with tempfile.TemporaryDirectory() as folder:
            c = collector.Collector(Path(folder), Path(folder))
            feeds = [{"source": "adsbhub", "collectedAt": NOW * 1000, "ac": []}]
            payload = {"version": 1, "sentAt": NOW * 1000, "feeds": feeds,
                       "radixwaveResult": {"jobId": self.job()["id"], "status": 200, "body": {"large": "x" * 750000}}}
            with patch.object(c, "payload", return_value=payload):
                encoded = json.loads(c.encoded_payload())
            self.assertEqual(encoded["feeds"], feeds)
            self.assertEqual(encoded["radixwaveResult"], {"jobId": self.job()["id"], "status": 503, "body": None})


class AirplanesBridgeTests(unittest.TestCase):
    def job(self, **more):
        return {"id": "00000000-0000-0000-0000-000000000002", "path": "/v2/point/58.7/-0.5/250",
                "expiresAt": (NOW + 45) * 1000, **more}

    def test_feeder_only_no_credentials_and_job_replay_survives_restart(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            response = MagicMock()
            response.status = 200
            response.read.return_value = json.dumps({"now": (NOW - 5) * 1000, "ac": [{
                "hex": "407abc", "lat": 60, "lon": -1, "seen_pos": 4, "alt_baro": "ground", "t": "S92"}]}).encode()
            response.__enter__.return_value = response
            with patch.object(collector.time, "time", return_value=NOW), \
                 patch.object(collector.subprocess, "run", return_value=Mock(returncode=0)), \
                 patch.object(collector.urllib.request, "urlopen", return_value=response) as fetch:
                bridge = collector.AirplanesBridge(root, root)
                bridge.run_job(self.job())
                self.assertEqual(fetch.call_count, 1)
                self.assertIsNone(fetch.call_args.args[0].get_header("Authorization"))
                body = bridge.pending_result()["body"]
                self.assertEqual(body["ac"][0]["observedAt"], (NOW - 9) * 1000)
                self.assertEqual(body["ac"][0]["alt_baro"], "ground")
                restarted = collector.AirplanesBridge(root, root)
                restarted.handle_reply({"airplanesAcknowledgedJobId": self.job()["id"]})
                restarted.run_job(self.job())
                self.assertEqual(fetch.call_count, 1)
                self.assertIsNone(restarted.pending_result())

    def test_no_feeder_no_lease_or_unbounded_query_means_no_request(self):
        with tempfile.TemporaryDirectory() as folder:
            bridge = collector.AirplanesBridge(Path(folder), Path(folder))
            with patch.object(collector.time, "time", return_value=NOW), \
                 patch.object(collector.subprocess, "run", return_value=Mock(returncode=1)), \
                 patch.object(collector.urllib.request, "urlopen") as fetch:
                bridge.run_job(self.job())
                fetch.assert_not_called()
            with patch.object(collector.time, "time", return_value=NOW), \
                 patch.object(collector.subprocess, "run", return_value=Mock(returncode=0)), \
                 patch.object(collector.urllib.request, "urlopen") as fetch:
                bridge.run_job(self.job(path="/v2/all"))
                bridge.run_job(self.job(path="https://example.com/"))
                bridge.run_job(self.job(expiresAt=(NOW - 1) * 1000))
                bridge.handle_reply({})
                fetch.assert_not_called()

    def test_airplanes_result_size_cannot_block_radixwave_or_existing_feeds(self):
        with tempfile.TemporaryDirectory() as folder:
            c = collector.Collector(Path(folder), Path(folder))
            radix = {"jobId": "00000000-0000-0000-0000-000000000001", "status": 200, "body": {"aircraft": []}}
            payload = {"version": 1, "sentAt": NOW * 1000, "feeds": [], "radixwaveResult": radix,
                       "airplanesResult": {"jobId": self.job()["id"], "status": 200, "body": {"large": "x" * 750000}}}
            with patch.object(c, "payload", return_value=payload):
                body = json.loads(c.encoded_payload())
            self.assertEqual(body["radixwaveResult"], radix)
            self.assertEqual(body["airplanesResult"]["status"], 503)
            self.assertEqual(body["feeds"], [])

    def test_airplanes_retry_after_is_not_shortened_at_midnight(self):
        with tempfile.TemporaryDirectory() as folder:
            bridge = collector.AirplanesBridge(Path(folder), Path(folder))
            error = urllib.error.HTTPError("https://api.airplanes.live", 429, "limited", {"Retry-After": "100000"}, None)
            with patch.object(collector.time, "time", return_value=NOW), \
                 patch.object(collector.subprocess, "run", return_value=Mock(returncode=0)), \
                 patch.object(collector.urllib.request, "urlopen", side_effect=error):
                bridge.run_job(self.job())
            self.assertEqual(bridge.pending_result()["retryAfter"], 100000)


if __name__ == "__main__":
    unittest.main()
