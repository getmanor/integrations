# Read-only adapters

Each module accepts one normalized device record and returns a stable device ID, display name, and typed readings. The built-in examples use invented records. Use a bridge you already operate to fetch and normalize observations before calling an adapter.

Supply an opaque, stable `id` of 1–48 ASCII letters, digits, underscores, or hyphens. Persist the same mapping across device renames and source refreshes. Dyson accepts `serial` and LG accepts `deviceId` as ID fallbacks when the value already follows these rules. Assign separate IDs to the washer and dryer halves of a tower. Pass a user-facing `name` or LG `deviceName` of up to 60 UTF-16 code units.

Set `online: false` when the bridge has confirmed a device is disconnected. Set `stale: true` when its source status or observation age makes the record too old to use. Offline takes precedence over stale. Both states suppress all values. Omit unread or uncertain fields so they stay unknown. Supply JavaScript numbers and booleans for numeric and boolean observations. Keep source credentials, routing fields, and diagnostic payloads in the bridge.

| Adapter | Bridge fields | Coverage |
| --- | --- | --- |
| Dyson | `connected`, `state`, `environmental`, optional `supportsHeat` | Purifier power, numeric fan speed or auto mode, oscillation, night mode, air temperature, humidity, PM2.5 and PM10, VOC and NO₂ indexes, reported filter life, heating mode and target |
| LG ThinQ | `kind`, `currentState`, `remainingTime`, optional `location` and `rawState` | Washer, dryer, and single-drum combo operation, known power states, and reported cycle time |
| GE Appliances SmartHQ | `kind` and `refrigerator`, `oven`, or `dishwasher` status record | Refrigerator doors, temperatures, setpoints, filter and ice status. Range, oven, and cooktop observations. Dishwasher state, cycle, door, and indicators |
| B-hyve | `status` and `zones` with numeric `station` fields | Controller run mode, watering state, active station, reported remaining seconds and rain delay hours, and watering state for the lowest 27 distinct station numbers |

### Dyson

Supply degrees Celsius (°C) for `environmental.temperature` and `state.heatTarget`. Values below −273.15 °C are unknown. Particulate readings use µg/m³, and the VOC and NO₂ indexes are unitless. These observations must be nonnegative. Humidity and filter life must be between 0 and 100 percent. With `state.speed: 'AUTO'`, the adapter reports automatic operation and marks the numeric fan speed unknown. Set `supportsHeat: false` when the source confirms the model lacks heating. Missing heat fields otherwise stay unknown.

### LG ThinQ

Provide `kind` or `deviceType` as `washer`, `dryer`, or `combo`. Use the provider's operation token in `currentState`. The adapter can also read `rawState.runState.currentState` and the associated hour and minute fields under `rawState.timer`. For a location-tagged array, pass the requested `MAIN` or `MINI` location. Pass a single tower half's state as the normalized `rawState`. The adapter derives known power states from the operation token. Cycle time requires an active or paused cycle. A normalized time label can be minutes such as `'45'` or an hours-and-minutes label such as `'1:05'`.

### GE Appliances SmartHQ

Supply fridge temperature and setpoint fields in Fahrenheit. Use `open` or `closed` for per-door status. For ranges and ovens, provide `oven.cavities` entries identified by the `position` values `single`, `upper`, and `lower`. Each cavity can carry its own Fahrenheit display and target values. Oven countdowns require confirmed cooking. Dishwasher time requires a running or paused cycle, and the phase requires running. The adapter leaves the Fahrenheit readings in their source units.

### B-hyve

Use `status.watering_status` for reported activity, `current_station`, and `current_time_remaining_sec`. Pass the bridge's current normalized controller status after it has checked freshness. The adapter reads confirmed activity from `watering_in_progress` and confirmed idle from `idle`, `watering_complete`, and `watering_stopped`. Reported rain delay hours describe the controller's value. Station keys come from numeric station identifiers and survive reordering or zone renaming.

These examples exercise mappings on synthetic records. Hardware, firmware variations, live delivery, and physical outcomes are outside the test coverage. The adapters contain only read functions.
