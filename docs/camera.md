# General camera

[Connect a real device](live.md#camera-status) with the opt-in local host. The examples below stay offline.

This read-only v2 example maps invented status samples. It never connects to a
camera, opens a stream, records video or runs detection.

From the repository root, inspect the two examples with Node 22 or newer.

```sh
node --input-type=module -e "import {examples, read} from './adapters/camera.mjs'; console.dir(examples.map(read), {depth: null})"
```

The provider is `camera`. Supply a stable public alias such as `camera-a` for
`id` and a public display label for `name`. Both pass through unchanged.
Keep vendor IDs, addresses, credentials, media and stream URLs out of the row.

| Input and reading key | Meaning for this sample |
| --- | --- |
| `streamAvailable` | Boolean indicating whether a live stream is available |
| `recording` | Boolean indicating whether recording is active |
| `personDetected` | Boolean indicating a person detection during the sample interval |
| `motionDetected` | Boolean indicating motion during the same interval |
| `framesPerSecond` | Measured frame rate in fps, a finite number at least zero |

The caller defines the observation interval and marks expired samples with
`stale: true`. Each field stands alone. For example, the porch sample reports
motion without a person detection. Supply `false` only for an observed negative
and zero for a measured zero. Missing or invalid fields produce `unknown`.
The garden sample has `online: false`, so all five readings are `offline`
even if marked stale. Offline, stale and unknown readings omit their values.

Run `node --test tests/camera.test.mjs` for the direct adapter tests.
