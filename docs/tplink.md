# TP-Link plugs and lights

[Connect a real device](live.md#tp-link-plugs-and-bulbs) with the opt-in local host. The examples below stay offline.

The [v2 adapter](../adapters/tplink.mjs) uses invented rows and runs entirely in
memory. Try these commands from the repository root with Node 22 or newer.

```sh
node --input-type=module <<'JS'
import {simulateV2} from './devices.mjs'

console.log(simulateV2({provider: 'tplink', id: 'plug-a', key: 'power', value: true}))
console.log(simulateV2({provider: 'tplink', id: 'light-a', key: 'brightness', value: 75}))
JS
```

Each call starts with the same examples and returns one confirmed device.
The fan starts off. The desk light starts on at 60%. The offline fixture
`plug-b` rejects commands.

| Input | Public reading | Simulated value |
| --- | --- | --- |
| `relay_state` or `light_state.on_off` equal to 0 or 1 | `power` | Boolean |
| Optional `light_state.brightness` | `brightness` in % | Integer from 1 through 100 |

A non-null relay takes precedence and exposes only power. A light without a
brightness field also exposes only power. A present but invalid brightness is
unknown. Each command needs an available reading for its own key. Adjusting
the saved level leaves power unchanged. To turn a light off, set power to false.

Use `status: 'online'` or, when status is absent, `online: true`. An offline
status or `online: false` takes precedence over `stale: true`. Offline, stale
and unconfirmed samples omit values and reject commands.

For a sequence of changes, pass the new synthetic row returned by
`simulate(row, {key, value})` to the next simulation. Call `read(row)` to get
the stable ID from `deviceId`, display name from `alias` and public readings.
The original row stays unchanged.
