# Device snapshot v1

A snapshot describes one fictional home. A client receives an object with `schemaVersion` equal to 1 and an array named `devices`.

```json
{
  "schemaVersion": 1,
  "devices": [
    {"provider":"meadow","id":"plug-1","name":"Porch lamp","capability":"switch","state":"off"},
    {"provider":"frost","id":"hall","name":"Hall","capability":"temperature","state":"available","celsiusTenths":215}
  ]
}
```

## Provider interface

Each provider module exports a unique `provider` string, a `capability`, a nonempty `examples` array of synthetic rows and a pure `read(row)` function. A switch also exports `simulate(row, value)`. Each example should be safe to copy with structuredClone.

Provider IDs start with a lowercase ASCII letter and contain up to 39 lowercase letters, numbers and hyphens. Device IDs contain 1–48 ASCII letters, digits, underscores or hyphens. Use a stable ID even when a user renames a device. The pair of provider and device ID identifies the device within the example home.

Return `id`, a display `name` of up to 60 UTF-16 code units, and a `state`. Do not include control characters, formatting codes or vertical bars in a name. A connected device with no usable reading is unknown. A disconnected device is offline even when it remembers a value.

| Capability | State | Reading | Control |
| --- | --- | --- | --- |
| switch | on, off | No additional field | Simulated power change |
| switch | offline, unknown | Omitted | Disabled |
| temperature | available | Integer celsiusTenths from −1000 through 2000 | Read-only |
| temperature | offline, unknown | Omitted | Read-only |

The host selects the public fields, checks identities and states, and drops stale temperature readings. It never forwards raw device rows to clients.

## Simulated power

Pass `{provider, id, action: 'setPower', value: true}` to the host's `simulate` function. Use a boolean for value. The host calls the chosen adapter with a copy of the synthetic row, then checks the new state and ID. It returns one device. The next snapshot still starts from the original examples.

This format models presentation and simulation only. It supplies no authority to control a device. The module loader runs ordinary local JavaScript and does not isolate untrusted code.

# Device snapshot v2

Use [devices.mjs](devices.mjs) to present a device with several readings. The original v1 host, clients and providers keep their own format. A v2 client explicitly requests v2 data. Each snapshot describes one example home.

```json
{
  "schemaVersion": 2,
  "devices": [
    {
      "provider": "watermeter", "id": "dial", "name": "Water meter",
      "readings": [
        {"key": "totalLitres", "kind": "number", "state": "unknown", "unit": "L"},
        {"key": "flowLitresPerMinute", "kind": "number", "state": "available", "unit": "L/min", "value": 0}
      ]
    }
  ]
}
```

- Call `mapDevice(provider, row)` for one device or `snapshotV2(entries)` with a dense array of `{provider, row}` objects. The default entries come from `examples()`. Each registered adapter exports a unique provider, synthetic examples and a pure `read(row)`. See [the device groups](README.md#explore-ten-device-adapters) for the input fields.
- The same provider, device ID and label rules as v1 apply. Each device has 1–32 readings with distinct keys following the device ID rules. Clients identify a reading by provider, device ID and key. Readings remain ordered as supplied.
- Each reading has a `kind` of `boolean`, `text` or `number`. Only numbers may have a unit, up to 12 UTF-16 code units. Text and unit labels follow the same character rules as names. Numbers must be finite. A reading with state `available` carries exactly one value of its declared kind, including zero or false when observed.
- An `unknown`, `offline`, `stale` or `unsupported` reading omits the value. The caller assesses sample age and sets `stale: true` on expired records. Explicit `online: false` takes precedence. Missing fields cannot establish zero use or an off state.
- To simulate a change on an available sample, call `simulateV2({provider:'hue', id:'lamp-a', key:'brightness', value:60})`. Only Hue power and brightness and TP-Link power support simulation. A successful call returns a new, confirmed device. Subsequent snapshots still use the original data.

Keep live transports, identity, storage, secrets and access checks in the host. An adapter has no authority over a home. The [water stream](docs/meter-stream.md) emits individual v2 devices, one per line. Wrap them in a snapshot to preview one observation at a time.
