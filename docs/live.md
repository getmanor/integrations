# Use a real device on your network

The local host turns device readings into the same [v2 snapshot](../CONTRACT.md#device-snapshot-v2) used by the Swift, Kotlin and web examples. Use Node.js 22 or newer on macOS or Linux. All actions are explicit. The host has no web server or background scan.

| Source | Reads | Optional writes |
| --- | --- | --- |
| [MediaMTX](#camera-status) | Main or secondary stream readiness | None |
| [Direct Kasa](#tp-link-plugs-and-bulbs) | Power and supported brightness | Power, or brightness on an already lit dimmable bulb |
| [Existing bridge](#use-an-existing-kasa-bridge) | Confirmed local relay state | Exact-device power with a separate direct readback |
| [Recorder or detector](#add-observations-from-your-host) | Recording, motion, person detection, frame rate | None |

This is a standalone developer host. Running it leaves your MANOR installation unchanged. The adapters have been tested with simulated transports. Physical models and firmware still need verification.

## Camera status

If you already run MediaMTX on this computer, use its [Control API](https://mediamtx.org/docs/other/control-api) on loopback. Keep your existing access controls. The CLI makes one GET request to the local v3 paths list on port 9997. It never requests a stream or contacts a camera directly.

Create a private file **outside the checkout** in a directory only you manage. Use one file per home. For example, create a new file with the following commands. Use an existing file only if you intend to edit it.

```sh
mkdir -p -m 700 "$HOME/.config/manor-kit"
file="$HOME/.config/manor-kit/devices.json"
(umask 077 && set -C && printf '%s\n' '{}' > "$file")
```

For a camera, replace the file contents with the following JSON. Set `path` and `subPath` to your existing MediaMTX path names. Use short public labels for `id` and `name`. Never use an address, serial number or private device ID as a label.

```json
{
  "cameras": [
    {"id": "front", "name": "Front door", "path": "porch", "subPath": "porch_low"}
  ]
}
```

```sh
node live/cli.mjs read "$file"
```

Up to 16 cameras are supported per file. If you omit `subPath`, the host also checks the primary path with the suffix `_sub`. A ready path yields `true`. At least one observed path and none ready yields `false`. A missing path pair, unavailable API or invalid response yields `unknown`. An idle camera can still be working normally.

For an authenticated server or another port, pass a trusted `fetchImpl` in the host API below. Have that function make the authorized request on the host and return a fresh Fetch `Response`. Keep addresses and authentication material out of shared snapshots. The CLI deliberately has no general URL or credential option.

## TP-Link plugs and bulbs

Install the [python-kasa](https://github.com/python-kasa/python-kasa/tree/0.10.2) driver in a local Python environment. This step is only for direct Kasa access.

```sh
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install -r live/requirements.txt
```

Use the private file from the camera example. Replace its contents for a Kasa-only setup or add the `tplink` array beside `cameras`. Replace the placeholder with the address of your own device. Choose `plug` or `bulb`. Use only devices you are authorized to manage.

```json
{
  "tplink": [
    {"id": "desk", "name": "Desk lamp", "kind": "bulb", "host": "REPLACE_WITH_PRIVATE_IPV4"}
  ]
}
```

```sh
node live/cli.mjs pair "$file" desk
node live/cli.mjs read "$file"
```

Pairing takes a single-device reading. It saves a fingerprint in `expectedId` in the private file. Only the local host uses that value. Pairing leaves control disabled. An unpaired entry stays unknown and the read command skips its address. When an address changes, update `host` and keep the fingerprint. For a replacement device, remove `expectedId`, set `allowControl` to `false` and pair again.

**Control is optional.** After pairing, set `allowControl` to `true` on the individual device only if you want to operate it. The following commands can change a real device. The brightness example requires a lit, dimmable bulb.

```sh
node live/cli.mjs set "$file" desk power on --apply
node live/cli.mjs set "$file" desk brightness 45 --apply
```

The host checks the device identity and current state, sends one command and checks the result with a new reading. A lost response can mean the change took effect. Check the physical state before trying again. There are no automatic command retries.

The direct reader accepts up to eight explicit private IPv4 addresses. It does not discover devices or sign in to a vendor. The worker checks the legacy local protocol, device family and standalone model before any write.

| Category | Model IDs accepted by the worker |
| --- | --- |
| Plugs | HS100, HS103, HS105, HS110, KP105, KP115, KP125 |
| Bulbs | LB100, LB110, LB120, LB130, KL110, KL120, KL125, KL130, KL135 |

An accepted model ID does not guarantee that a particular firmware exposes this protocol. Newer authenticated devices, Tapo, multi-outlet devices, switches, dimmers and strips are outside the direct reader. Use the bridge interface when an existing host already owns connectivity and authorization.

## Add observations from your host

Import [the host API](../live/host.mjs) on the backend. Supply one authorized home's configuration at a time. The following example uses an existing trusted host for its transport and activity measurements.

```js
import {readHome} from './live/host.mjs'

export async function snapshotForHome(config, host) {
  return readHome(config, {
    fetchImpl: (_endpoint, options) => host.listLocalMediaPaths(options),
    observations: await host.currentCameraReadings(),
  })
}
```

Supply observations as an array of objects with the matching public camera `id`, primary `path` and `observedAt` in Unix milliseconds. Optional fields are `recording`, `motionDetected`, `personDetected` and `framesPerSecond`. Supply actual booleans and a finite, nonnegative measured frame rate. The host ignores expired, future, duplicate or mismatched observations. One observation can remain useful for up to 45 seconds. Stream readiness alone cannot establish any of these measurements.

The local API also exports `pair(config, id)`, which returns private configuration for the host to store, and `control(config, command)`, which returns one verified public device. The latter accepts the [v2 command shape](controls.md). Authorize the caller for the exact home, device and action before invoking it. Never let a client supply the configuration or transport.

## Use an existing Kasa bridge

[The bridge module](../live/bridge.mjs) adapts MANOR-style relay data using the transport your backend already authenticates. This interface never needs a vendor login in the kit.

```js
import {readBridge, setBridgePower} from './live/bridge.mjs'

export function deviceStatus(bindings, bridge) {
  return readBridge(bindings, {listLights: () => bridge.listLights()})
}

export function applyAuthorizedPower(bindings, command, bridge) {
  return setBridgePower(bindings, command, {
    listLights: () => bridge.listLights(),
    trigger: request => bridge.trigger(request),
    confirm: deviceId => bridge.readDeviceDirectly(deviceId),
  })
}
```

- Each private binding maps `deviceId` to a distinct public `id` and `name`. The optional `allowPower` flag defaults to false. Up to 64 bindings and inventory rows are accepted.
- `listLights()` returns `{success: true, devices, exactDeviceControl}`. Each selected device needs a matching `deviceId`, `status: 'online'`, a numeric `relay_state` of 0 or 1, and `sampleAgeSec` from 0 through 45. An unread relay with a placeholder zero stays unknown.
- Writes require `allowPower: true` and `exactDeviceControl: true`. The request carries `{deviceId, state, exactDevice: true}`. The acknowledgement must confirm success, exact targeting and the requested numeric state.
- `confirm(deviceId)` must read the device directly after the acknowledgement. Return a matching online row with `observedAt` set to the time of that measurement in Unix milliseconds on the host clock. For example, a newly measured row can be `{deviceId, status: 'online', relay_state: 1, sampleAgeSec: 0, observedAt}`. The measurement must fall within the confirmation call and be at most 45 seconds old. The reported age must also fit within that call. Never timestamp a cached value as new.
- If a fresh direct read is unavailable, leave power control off. A failed confirmation means the relay may already have changed. Read it again before deciding whether to send another command. The host owns authorization and timeouts on every callback.

Keep all binding data, raw responses, bridge addresses and logs on the trusted backend. Share only the normalized device or snapshot with your clients.
