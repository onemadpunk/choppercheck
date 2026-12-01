import importlib.util
import io
import json
import tempfile
import unittest
import urllib.error
from contextlib import redirect_stdout, redirect_stderr
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("adsbiq", Path(__file__).parents[1] / "scripts/pi/adsbiq-access.py")
adsbiq = importlib.util.module_from_spec(spec)
spec.loader.exec_module(adsbiq)


class AccessTests(unittest.TestCase):
    def test_identity_survives_repeated_setup(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(adsbiq, "CONFIG", Path(folder) / "private"), \
                patch("sys.argv", ["adsbiq-access.py", "init"]), redirect_stdout(io.StringIO()):
            adsbiq.main()
            first = adsbiq.identity()
            adsbiq.main()
            self.assertEqual(adsbiq.identity(), first)

    def test_registration_keeps_credentials_private_and_out_of_output(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(adsbiq, "CONFIG", Path(folder) / "private"), \
                patch("sys.argv", ["adsbiq-access.py", "register"]), patch.object(adsbiq, "identity", return_value="private-uuid"), \
                patch.object(adsbiq, "request_json", return_value=({"status": "ok", "uuid": "private-uuid", "api_token": "secret-token", "hmac_key": "secret-hmac"}, {})) as request:
            output = io.StringIO()
            with redirect_stdout(output), redirect_stderr(output):
                adsbiq.main()
            self.assertNotIn("secret", output.getvalue())
            stored = json.loads((adsbiq.CONFIG / "registration.json").read_text())
            self.assertEqual(stored["api_token"], "secret-token")
            self.assertEqual(request.call_args.args[1], {
                "uuid": "private-uuid", "name": "ChopperCheck", "lat": 0, "lng": 0, "alt": 0})

    def test_failed_registration_does_not_destroy_an_existing_credential(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(adsbiq, "CONFIG", Path(folder) / "private"), \
                patch("sys.argv", ["adsbiq-access.py", "register"]), patch.object(adsbiq, "identity", return_value="private-uuid"), \
                patch.object(adsbiq, "request_json", return_value=({"error": "rejected"}, {})):
            path = adsbiq.CONFIG / "registration.json"
            adsbiq.private_write(path, '{"hmac_key":"existing-secret"}')
            with self.assertRaises(ValueError):
                adsbiq.main()
            self.assertEqual(json.loads(path.read_text())["hmac_key"], "existing-secret")

    def test_heartbeat_requires_server_confirmation_of_hmac(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(adsbiq, "CONFIG", Path(folder) / "private"), \
                patch("sys.argv", ["adsbiq-access.py", "heartbeat"]), patch.object(adsbiq, "identity", return_value="private-uuid"), \
                patch.object(adsbiq, "request_json", return_value=({"status": "ok", "hmac_verified": False}, {})):
            adsbiq.private_write(adsbiq.CONFIG / "registration.json", '{"hmac_key":"existing-secret"}')
            with self.assertRaises(ValueError):
                adsbiq.main()

    def test_rate_limit_cooldown_survives_the_next_invocation(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(adsbiq, "CONFIG", Path(folder) / "private"), \
                patch("sys.argv", ["adsbiq-access.py", "probe"]), patch.object(adsbiq.time, "time", return_value=1800000000), \
                patch.object(adsbiq, "request_json", side_effect=urllib.error.HTTPError(
                    "https://api.adsbiq.com/", 429, "limited", {"Retry-After": "600"}, None)) as request:
            with self.assertRaises(urllib.error.HTTPError):
                adsbiq.main()
            with self.assertRaisesRegex(ValueError, "cooldown"):
                adsbiq.main()
            self.assertEqual(request.call_count, 1)
            self.assertEqual(json.loads((adsbiq.CONFIG / "probe-budget.json").read_text())["nextAt"], 1800000600)


if __name__ == "__main__":
    unittest.main()
