"""Synthetic, offline tests. No driver installation or device needed."""

import hashlib
import json
import unittest
from unittest.mock import AsyncMock, Mock

from live import kasa

PLUG = {"model": "HS103(US)", "type": "IOT.SMARTPLUGSWITCH", "deviceId": "fiction", "relay_state": 0}
BULB = {"model": "KL130", "mic_type": "IOT.SMARTBULB", "deviceId": "fiction", "is_dimmable": 1,
        "light_state": {"on_off": 1, "brightness": 50}}
ID = hashlib.sha256(b"fiction").hexdigest()
POWER = {"expectedId": ID, "command": {"key": "power", "value": True}}
LEVEL = {"expectedId": ID, "command": {"key": "brightness", "value": 100}}


def request(kind="plug", **fields):
    return json.dumps({"host": "10.0.0.8", "kind": kind, **fields}).encode()


class WorkerTest(unittest.TestCase):
    def setUp(self):
        self.device = Mock(LIGHT_SERVICE="bulb", SET_LIGHT_METHOD="change")
        self.device.disconnect = AsyncMock()
        self.device.protocol.query = AsyncMock(return_value={"system": {"set_relay_state": {"err_code": 0}}})
        self.factory = Mock(return_value=self.device)

    def call(self, raw, *samples):
        self.device.get_sys_info = AsyncMock(side_effect=samples)
        result = kasa.run(raw, self.factory)
        self.device.disconnect.assert_awaited_once()
        self.device.disconnect.reset_mock()
        return result

    def test_validation_before_driver_import(self):
        for host in ("example.invalid", "127.0.0.1", "::1", "172.32.0.1", "192.168.1.255",
                     "169.254.1.1", "192.168.0.0", "10.0.00.2", 123, ["10.0.0.2"]):
            self.assertEqual(kasa.run(request(host=host), self.factory), {"state": "unavailable"})
        for raw in (b"{", request() + b" " * 512, request()[:-1] + b',"kind":"plug"}',
                    request(kind="camera"), request(extra=True), request(command=POWER["command"]),
                    request(**LEVEL), request(expectedId="invalid"), request(command=None, expectedId=ID)):
            self.assertEqual(kasa.run(raw, self.factory), {"state": "unavailable"})
        for key, value in (("power", 1), ("power", "false"), ("brightness", True),
                           ("brightness", 0), ("brightness", 101), ("brightness", 2.5), ("color", 50)):
            raw = request("bulb", expectedId=ID, command={"key": key, "value": value})
            self.assertEqual(kasa.run(raw, self.factory), {"state": "unavailable"})
        self.factory.assert_not_called()

    def test_only_safe_fields_stable_across_renames_and_addresses(self):
        expected = {"state": "available", "fingerprint": ID, "power": False}
        for host, alias in (("172.16.1.2", "first"), ("192.168.2.3", "renamed")):
            self.assertEqual(self.call(request(host=host), dict(PLUG, alias=alias)), expected)
            self.factory.assert_called_with(host, "plug")
        other = self.call(request(), dict(PLUG, deviceId="another"))
        self.assertNotEqual(other["fingerprint"], ID)
        self.device.protocol.query.assert_not_awaited()

    def test_rejects_other_devices_and_missing_readings(self):
        for change in ({"children": []}, {"length": 2}, {"dev_name": "Wall Switch"},
                       {"model": "HS220"}, {"model": "HS107"}, {"dev_name": "Dimmer"},
                       {"type": "camera"}, {"mic_type": "camera"}, {"deviceId": ""},
                       {"relay_state": False}, {"relay_state": None}, {"light_state": {}}):
            self.assertEqual(self.call(request(**POWER), dict(PLUG, **change)), {"state": "unsupported"})
        for wrong in (PLUG, dict(BULB, length=5), dict(BULB, model="KL430"),
                      dict(BULB, is_dimmable=0), dict(BULB, light_state={"on_off": 0, "brightness": 30}),
                      dict(BULB, light_state={"on_off": 1, "brightness": 0})):
            self.assertEqual(self.call(request("bulb", **LEVEL), wrong), {"state": "unsupported"})
        self.device.protocol.query.assert_not_awaited()

    def test_offline_or_wrong_identity(self):
        self.assertEqual(self.call(request(**POWER), TimeoutError("private")), {"state": "unavailable"})
        for fields in (POWER, {"expectedId": ID}):
            self.assertEqual(self.call(request(**fields), dict(PLUG, deviceId="another")), {"state": "mismatch"})
        self.device.protocol.query.assert_not_awaited()

    def test_missing_driver(self):
        self.factory.side_effect = kasa.DriverUnavailable
        self.assertEqual(kasa.run(request(), self.factory), {"state": "dependency"})

    def test_verified_plug(self):
        result = self.call(request(**POWER), PLUG, dict(PLUG, relay_state=1))
        self.assertEqual(result, {"state": "available", "fingerprint": ID, "power": True})
        self.device.protocol.query.assert_awaited_once_with(
            {"system": {"set_relay_state": {"state": 1}}}, retry_count=0)

    def test_bulb_power_and_brightness(self):
        query = self.device.protocol.query
        query.return_value = {"bulb": {"change": {"err_code": 0}}}
        off = dict(BULB, light_state={"on_off": 0, "dft_on_state": {"brightness": 30}})
        self.assertEqual(self.call(request("bulb"), off), {"state": "available", "fingerprint": ID, "power": False})
        self.assertEqual(self.call(request("bulb", **POWER), off, BULB)["brightness"], 50)
        query.assert_awaited_once_with({"bulb": {"change": {"on_off": 1, "ignore_default": 0}}}, retry_count=0)
        query.reset_mock()
        bright = dict(BULB, light_state={"on_off": 1, "brightness": 100})
        self.assertEqual(self.call(request("bulb", **LEVEL), BULB, bright)["brightness"], 100)
        query.assert_awaited_once_with(
            {"bulb": {"change": {"on_off": 1, "ignore_default": 1, "brightness": 100}}}, retry_count=0)

    def test_no_retry_or_optimistic_confirmation(self):
        query = self.device.protocol.query
        for after in (PLUG, TimeoutError(), dict(PLUG, relay_state=1, deviceId="another"),
                      dict(PLUG, relay_state=1, children=[])):
            self.assertEqual(self.call(request(**POWER), PLUG, after), {"state": "unconfirmed"})
            query.assert_awaited_once()
            query.reset_mock()
        for failure in (TimeoutError("private"), {"system": {"set_relay_state": {"err_code": -1}}}):
            query.side_effect = [failure]
            self.assertEqual(self.call(request(**POWER), PLUG), {"state": "unconfirmed"})
            query.assert_awaited_once()
            query.reset_mock()
