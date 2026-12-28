# Build a simulated command on Swift or Kotlin

The native control models take a v2 snapshot and a proposed value for one
`provider`, `id` and `key`. On success they return a JSON object for the kit's
`simulateV2` function. They read the snapshot and construct a command locally.

| Provider | Reading key | Accepted JSON value |
| --- | --- | --- |
| `tplink` | `power` | `true` or `false` |
| `hue` | `power` | `true` or `false` |
| `hue` | `brightness` | An integer from 1 through 100 |

The selected reading must exist exactly once on the selected device, have
state `available`, and contain a valid current value of the expected type.
In the v2 snapshot, device connectivity and freshness are represented by
the reading's state. Offline, stale, unknown and unsupported readings
all reject commands. The simulator checks the command again against its
own input entries, using the same provider and device identity.

Swift callers can use `DeviceControl.command(snapshot:provider:id:key:value:)`
and compile with `-D DEVICE_CONTROL_LIBRARY` to omit the CLI entrypoint. The
Swift API returns a dictionary suitable for `JSONSerialization`. Kotlin
callers can use `DeviceControl.command(snapshot, provider, id, key, value)`,
which takes and returns a `JSONObject`.

## Try the synthetic fixtures

Use Swift with Foundation, Kotlin/JVM, and the same local JSON JAR as the
[preview clients](../clients/README.md). Run from the repository root.

```sh
out=$(mktemp -d)
node snapshot-v2.mjs > "$out/devices.json"
swiftc -parse-as-library clients/DeviceControl.swift -o "$out/device-control"
kotlinc -cp "$JSON_JAR" clients/DeviceControl.kt -d "$out/device-control.jar"

"$out/device-control" hue lamp-a brightness 75 < "$out/devices.json" > "$out/swift.json"
kotlin -cp "$out/device-control.jar:$JSON_JAR" DeviceControlKt hue lamp-a brightness 75 \
  < "$out/devices.json" > "$out/kotlin.json"

node --input-type=module - "$out/swift.json" "$out/kotlin.json" <<'JS'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {simulateV2} from './devices.mjs'

for (const path of process.argv.slice(2)) {
  const command = JSON.parse(readFileSync(path, 'utf8'))
  assert.deepEqual(command, {provider: 'hue', id: 'lamp-a', key: 'brightness', value: 75})
  const result = simulateV2(command)
  assert.equal(result.readings.find(reading => reading.key === 'brightness').value, 75)
}
JS
```

To try a switch, pass `tplink plug-a power true`. To exercise rejection, pass
`tplink plug-b power true` for the offline fixture, `hue lamp-b brightness 75`
for the fixed-output fixture, or `hue lamp-a brightness 101` for a value out of
range. Both clients exit with a nonzero status and leave stdout empty on
these errors.
