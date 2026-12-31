# Build a simulated command on Swift or Kotlin

For authorized local commands with a fresh readback, see [the host guide](live.md#tp-link-plugs-and-bulbs). The examples below stay offline.

The native control models take a v2 snapshot and a proposed value for one
`provider`, `id` and `key`. On success they return a JSON object for the kit's
`simulateV2` function. They read the snapshot and construct a command locally.

| Provider | Reading key | Accepted JSON value |
| --- | --- | --- |
| `tplink` | `power` | `true` or `false` |
| `tplink` | `brightness` | A whole percentage from 1 through 100 |

Plugs support power only. Dimmable lights also support brightness.
Camera readings are read-only.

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
swiftc -parse-as-library clients/DeviceControl.swift -o "$out/device-control"
kotlinc -cp "$JSON_JAR" clients/DeviceControl.kt -d "$out/device-control.jar"

node --input-type=module - "$out" "$JSON_JAR" <<'JS'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {simulateV2, snapshotV2} from './devices.mjs'

const [out, jar] = process.argv.slice(2)
const snapshot = snapshotV2()
const input = JSON.stringify(snapshot)
const light = snapshot.devices.find(d => d.provider === 'tplink' && d.id === 'light-a')
const level = light.readings.find(r => r.key === 'brightness')
level.state = 'stale'
delete level.value
const stale = JSON.stringify(snapshot)
for (const [bin, ...args] of [
  [`${out}/device-control`],
  ['kotlin', '-cp', `${out}/device-control.jar:${jar}`, 'DeviceControlKt'],
]) {
  const run = (provider, id, key, value, data = input) => spawnSync(
    bin, [...args, provider, id, key, JSON.stringify(value)], {input: data, encoding: 'utf8'}
  )
  for (const [id, key, value] of [
    ['plug-a', 'power', true],
    ['light-a', 'brightness', 1],
    ['light-a', 'brightness', 100],
  ]) {
    const result = run('tplink', id, key, value)
    assert.equal(result.status, 0, result.stderr)
    const command = JSON.parse(result.stdout)
    assert.deepEqual(command, {provider: 'tplink', id, key, value})
    const device = simulateV2(command)
    assert.equal(device.readings.find(reading => reading.key === key).value, value)
  }
  for (const result of [
    run('camera', 'camera-a', 'power', true),
    run('tplink', 'plug-a', 'brightness', 75),
    run('tplink', 'light-a', 'brightness', 75, stale),
    run('tplink', 'light-a', 'brightness', 0),
    run('tplink', 'light-a', 'brightness', 101),
    run('tplink', 'light-a', 'brightness', 1.5),
  ]) {
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
  }
}
JS
```

The checks finish silently when both clients produce commands that the
simulator confirms and reject all invalid examples without printing a command.
