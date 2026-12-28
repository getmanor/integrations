# Matter sensors, thermostats and water meters

These adapters map invented device rows into read-only v2 readings. Each row
needs a stable ASCII `id` and a display `name`. The module exports two sample
rows. Pass `{provider, row}` entries to `snapshotV2` for a sample home.

| Adapter | Input fields alongside identity and status | Reading keys |
| --- | --- | --- |
| Matter | `temperatureC`, `humidityPercent`, `illuminanceLux`, `occupied` | Same as input fields for supported measurements present in the row |
| Thermostat | `ambientTemperatureCelsius`, `ambientHumidityPercent`, `heatSetpointCelsius`, `coolSetpointCelsius`, `mode` | `temperatureC`, `humidityPercent`, `heatSetpointC`, `coolSetpointC`, `mode` |
| Water meter | `totalLitres`, `flowLitresPerMinute`, `confidence` | `totalLitres`, `flowLitresPerMinute` |

Set `online: false` for a disconnected device or `stale: true` for an expired
sample. Offline takes precedence over stale. Both suppress retained values.
Pass `null` for a missing sample from a known Matter measurement to keep its
reading key visible as unknown. A Matter row with no recognized measurements
reports an unsupported sensor when current.

A host can flatten decoded sensor fields to the Matter row using degrees Celsius,
percent relative humidity, lux and boolean occupancy. Pass decoded thermostat
state with separate heat and cool targets to preserve both in automatic mode.
Thermostat modes are case-insensitive at input. `HEAT_COOL` maps to `auto`.
Missing or unrecognized mode values are unknown.

Map a processed meter sample to litres and litres per minute. Confidence must
be a finite number from 0 through 1. Below 0.8, or when confidence is invalid
or missing, both water readings are unknown and carry no values. At confidence
0.8 or higher, each reading still requires its own finite nonnegative value.
Zero flow is valid. Use an absent or null flow field when a sample provides
only the total.

Run the focused suite with `node --test tests/phase3.test.mjs`.
