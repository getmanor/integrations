# Airthings, TP-Link and Philips Hue

The Phase 1 adapters return device readings from invented JavaScript objects. Call
`read(row)` with a stable ASCII device ID and a display name. Use the `examples`
array in each module as a starting point.

| Adapter | Input fields | Reading keys |
| --- | --- | --- |
| Airthings | `id`, `name` and a `data` object containing numeric samples | `temp`, `humidity`, `co2`, `voc`, `pressure`, `radon`, `pm1`, `pm25` (also accepts `pm2_5`), `battery` |
| TP-Link | `deviceId`, `alias`, `status` and `relay_state` (or `light_state.on_off`) | `power` |
| Philips Hue | `id`, `name` and Hue v1-style `state` with `reachable`, `on` and optional `bri` | `power`, `brightness` |

Pass `online: false` for a disconnected device and `stale: true` for an
expired sample. Offline takes precedence over stale, and both suppress cached
values. TP-Link also recognizes `status: 'offline'` and Hue recognizes
`state.reachable: false`. Pass `online: true` for TP-Link or Hue when the source
has affirmative connection evidence and omits the vendor connection field.
Forward finite numeric Airthings samples in the units displayed by the adapter:
degrees Celsius, percent, ppm, ppb, hPa, Bq/m³, and µg/m³ as applicable.
Temperature must be at or above −273.15 °C. Humidity and battery percentage
must be between 0 and 100. The remaining measurements must be nonnegative.
Invalid values are unknown when the sample is current.

For TP-Link, `simulate(row, {key: 'power', value: true})` sets the simulated
relay. For Hue, the same command sets simulated power while a
`{key: 'brightness', value: 75}` command changes the remembered level.
Hue maps its 1–254 range to integer percentages from 1 to 100. Power represents
whether the lamp is emitting light, including when the saved brightness remains
visible on an off lamp. Brightness requires a dimmable light with a usable
reported level. Commands return a new object and work entirely on local data.

Run the focused tests with `node --test tests/phase1.test.mjs`.
