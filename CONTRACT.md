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
