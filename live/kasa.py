"""One local legacy Kasa request. Run with python -I to isolate the driver import."""

import asyncio
import contextlib
import hashlib
import importlib.metadata
import ipaddress
import json
import logging
import os
import re
import sys

PRIVATE = tuple(map(ipaddress.IPv4Network, ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")))
MAX_BYTES = 512
TIMEOUT = 3
PLUG_MODELS = {"HS100", "HS103", "HS105", "HS110", "KP105", "KP115", "KP125"}
BULB_MODELS = {"LB100", "LB110", "LB120", "LB130", "KL110", "KL120", "KL125", "KL130", "KL135"}


def unique_fields(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError
    return obj


def level(value):
    return type(value) is int and 1 <= value <= 100


def parse(raw):
    if len(raw) > MAX_BYTES:
        raise ValueError
    req = json.loads(raw.decode("ascii"), object_pairs_hook=unique_fields)
    if not isinstance(req, dict) or req.keys() - {"host", "kind", "expectedId", "command"}:
        raise ValueError
    host = req["host"]
    ip = ipaddress.IPv4Address(host)
    if (str(ip) != host or ip.packed[-1] in (0, 255)
            or not any(ip in net for net in PRIVATE) or req["kind"] not in ("plug", "bulb")):
        raise ValueError
    if "expectedId" in req and not re.fullmatch("[0-9a-f]{64}", req["expectedId"]):
        raise ValueError
    if "command" in req:
        cmd = req["command"]
        if "expectedId" not in req or not isinstance(cmd, dict) or cmd.keys() != {"key", "value"}:
            raise ValueError
        key, value = cmd["key"], cmd["value"]
        if not ((key == "power" and type(value) is bool)
                or (key == "brightness" and req["kind"] == "bulb" and level(value))):
            raise ValueError
    return req


def observe(info, kind):
    """Accept only known standalone models. Never use an address or alias as identity."""
    if not isinstance(info, dict) or info.keys() & {"children", "length", "brightness"}:
        return None
    family = "IOT.SMARTPLUGSWITCH" if kind == "plug" else "IOT.SMARTBULB"
    if {info[k] for k in ("type", "mic_type") if k in info} != {family}:
        return None
    model = re.fullmatch(r"([A-Z0-9]+)(?:\([A-Z]{2}\))?", info.get("model", ""))
    name = info.get("dev_name", "").lower()
    if not model or re.search(r"strip|dimmer|switch|camera", name):
        return None
    identifier = info.get("deviceId")
    if not isinstance(identifier, str) or not re.fullmatch("[A-Za-z0-9_-]{3,128}", identifier):
        return None
    sample = {"state": "available", "fingerprint": hashlib.sha256(identifier.encode("ascii")).hexdigest()}
    if kind == "plug":
        if model[1] not in PLUG_MODELS or "light_state" in info or "light" in name:
            return None
        power = info.get("relay_state")
    else:
        light = info.get("light_state")
        if model[1] not in BULB_MODELS or "relay_state" in info or not isinstance(light, dict):
            return None
        power = light.get("on_off")
        # A brightness write implicitly turns a bulb on. Never offer it while off.
        if power == 1 and info.get("is_dimmable") == 1 and level(light.get("brightness")):
            sample["brightness"] = light["brightness"]
    if type(power) is not int or power not in (0, 1):
        return None
    sample["power"] = bool(power)
    return sample


class DriverUnavailable(Exception):
    pass


def connect(host, kind):
    try:
        if importlib.metadata.version("python-kasa") != "0.10.2":
            raise DriverUnavailable
        from kasa.iot import IotBulb, IotPlug
    except ImportError as exc:
        raise DriverUnavailable from exc

    return IotPlug(host) if kind == "plug" else IotBulb(host)


async def write_once(device, kind, cmd):
    # High-level methods use the driver's default retries. Send one explicit query.
    value = cmd["value"]
    if kind == "plug":
        service, method = "system", "set_relay_state"
        params = {"state": int(value)}
    else:
        service, method = device.LIGHT_SERVICE, device.SET_LIGHT_METHOD
        if cmd["key"] == "brightness":
            params = {"on_off": 1, "ignore_default": 1, "brightness": value}
        else:
            params = {"on_off": int(value), "ignore_default": int(not value)}
    reply = await device.protocol.query({service: {method: params}}, retry_count=0)
    return reply[service].get("err_code", 0) == 0 and reply[service][method].get("err_code") == 0


async def execute(req, factory):
    kind = req["kind"]
    device = factory(req["host"], kind)
    try:
        before = observe(await asyncio.wait_for(device.get_sys_info(), TIMEOUT), kind)
        if before is None:
            return {"state": "unsupported"}
        if "expectedId" in req and before["fingerprint"] != req["expectedId"]:
            return {"state": "mismatch"}
        cmd = req.get("command")
        if not cmd:
            return before
        key = cmd["key"]
        if key not in before:
            return {"state": "unsupported"}
        try:
            if await asyncio.wait_for(write_once(device, kind, cmd), TIMEOUT):
                after = observe(await asyncio.wait_for(device.get_sys_info(), TIMEOUT), kind)
                if after and after["fingerprint"] == req["expectedId"] and after.get(key) == cmd["value"]:
                    return after
        except Exception:
            pass  # A lost response may still mean that the command took effect.
        return {"state": "unconfirmed"}
    finally:
        with contextlib.suppress(Exception):
            await asyncio.wait_for(device.disconnect(), 0.5)


def run(raw, factory=connect):
    try:
        return asyncio.run(execute(parse(raw), factory))
    except DriverUnavailable:
        return {"state": "dependency"}
    except Exception:
        return {"state": "unavailable"}


if __name__ == "__main__":
    logging.disable(logging.CRITICAL)
    with open(os.devnull, "w") as sink, contextlib.redirect_stderr(sink), contextlib.redirect_stdout(sink):
        result = run(sys.stdin.buffer.read(MAX_BYTES + 1))
    print(json.dumps(result))
