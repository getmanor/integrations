"""Optional driver contract tests. Replace the transport before any device request."""
import hashlib
import importlib.metadata
import json
import unittest
from unittest.mock import patch

from live import kasa

try:
    available = importlib.metadata.version("python-kasa") == "0.10.2"
except importlib.metadata.PackageNotFoundError:
    available = False


@unittest.skipUnless(available, "install live/requirements.txt to check the real driver")
class DriverTest(unittest.TestCase):
    def check_change(self, kind, key, value, info, change, response, final):
        from kasa.transports import XorTransport
        calls = []

        async def send(_transport, request):
            calls.append(json.loads(request))
            if len(calls) == 2:
                return response
            return {"system": {"get_sysinfo": dict(info if len(calls) == 1 else final, err_code=0)}}

        fingerprint = hashlib.sha256(info["deviceId"].encode()).hexdigest()
        data = {"host": "10.0.0.6", "kind": kind, "expectedId": fingerprint, "command": {"key": key, "value": value}}
        with patch.object(XorTransport, "send", send), patch("socket.socket.connect", side_effect=AssertionError):
            actual = kasa.run(json.dumps(data).encode())
        self.assertEqual(actual["state"], "available")
        self.assertEqual(actual[key], value)
        self.assertEqual(len(calls), 3)
        self.assertEqual(calls[0], calls[-1])
        self.assertEqual(list(calls[0]["system"]), ["get_sysinfo"])
        self.assertEqual(calls[1], change)

    def test_plug_power(self):
        before = {"model": "HS105", "type": "IOT.SMARTPLUGSWITCH", "deviceId": "fiction", "relay_state": 0}
        self.check_change("plug", "power", True, before,
                          {"system": {"set_relay_state": {"state": 1}}},
                          {"system": {"set_relay_state": {"err_code": 0}}}, dict(before, relay_state=1))

    def test_bulb_brightness(self):
        before = {"model": "KL130", "mic_type": "IOT.SMARTBULB", "deviceId": "fiction-bulb",
                  "is_dimmable": 1, "light_state": {"on_off": 1, "brightness": 35}}
        service, method = "smartlife.iot.smartbulb.lightingservice", "transition_light_state"
        self.check_change("bulb", "brightness", 48, before,
                          {service: {method: {"brightness": 48, "on_off": 1, "ignore_default": 1}}},
                          {service: {method: {"err_code": 0}}}, dict(before, light_state={"on_off": 1, "brightness": 48}))
