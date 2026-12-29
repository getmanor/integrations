# MANOR Integrations

Develop a TP-Link plug or light adapter, or map camera status from any brand. The Node.js host, browser, Swift and Kotlin examples share one JSON snapshot. Give your coding agent the [adapter guide](AGENTS.md) and a fictional example to get started.

**Local developer preview.** The kit uses invented devices and runs without a MANOR account, cloud service or hardware. It does not connect to a vendor, show video or install integrations in a home. Node.js 22 or newer is enough for the core examples.

## Start with a device

| Adapter | Try it |
| --- | --- |
| [TP-Link plugs and lights](docs/tplink.md) | Turn the fan on. Dim the desk light and check that the level survives a simulated power cycle. |
| [General camera](docs/camera.md) | Compare stream availability, recording, motion, person detection and frame rate across an online and an offline camera. |

```sh
git clone https://github.com/getmanor/integrations.git
cd integrations
node --test
node preview-v2.mjs
```

Open the [interactive example home](demo/README.md) to change a simulated device and inspect the shared JSON. Run `node snapshot-v2.mjs` to print the initial response. The [Swift, Kotlin and web clients](clients/README.md#device-snapshot-v2) display the same readings. The [command examples](docs/controls.md) show how a mobile client requests a change.

## Build an adapter with your agent

Try this prompt with a coding agent in the checkout.

> Read AGENTS.md and CONTRACT.md. Build a read-only adapter for a fictional camera with separate motion and person detection. Reuse the shared v2 format. Test missing and stale data, a measured zero frame rate and two devices with different IDs. Confirm the preview contains no raw connection fields. Use only invented records. Run the tests and show the preview.

## Original switch and sensor examples

The v1 examples are still available for projects that use a single reading per device.

```sh
node demo.mjs
node preview.mjs
```

A few of the rows you'll see

```text
kasa-example/plug-1 | Desk lamp | on | enabled
meadow/plug-1 | Porch lamp | off | enabled
frost/hall | Hall | 21.5 °C | read-only
frost/loft | Loft | offline | read-only
```

Both plugs have the same local ID. Each belongs to a different provider. The loft sensor has an old reading, which the client hides when the sensor goes offline.

To create a v1 provider, use either starter command.

```sh
node create.mjs acorn switch
# Or create a read-only sensor
node create.mjs birch temperature
```

The starter writes one file under `providers/`. Follow its instructions to register the file in [catalog.mjs](catalog.mjs). Customize the example rows and mapping, add tests, then run `node --test` and `node preview.mjs`. Use `node demo.mjs` to print the exact JSON shared by the three clients.

## What you can change

| Goal | Start here |
| --- | --- |
| Map a switch that can be on, off, offline or unknown | [Fern switch](providers/fern.mjs) and [its test](tests/fern.test.mjs) |
| Map an indoor or outdoor reading | [Frost sensor](providers/frost.mjs) |
| Understand the backend example | [Contract](CONTRACT.md) and [offline host](lab.mjs) |
| Compare mobile and web output | [Swift, Kotlin and JavaScript](clients/README.md) |
| Propose a new device type | [Contribution guide](CONTRIBUTING.md) |

This is a local development tool. Review third-party code before running it. Node executes it with your permissions. Keep credentials, real device exports and household data out of the project. Product names identify example data formats. The kit has no vendor affiliation.

[MANOR](https://mymanor.click) · [Security](SECURITY.md) · [Apache License 2.0](LICENSE)
