# MANOR Integrations

Build a device adapter with your coding agent and see how its data would look on iOS, Android and the web. Start with a switch or a temperature sensor. Run the examples with Node.js 22 or newer. No account, cloud service, hardware or dependency installation is required.

**Developer preview.** Every device is fictional. The examples run on your computer and cannot be installed into the MANOR apps or a home box. The Swift, Kotlin and web examples are standalone view models. They show the text and control states a user would see.

## Try the examples

```sh
git clone https://github.com/getmanor/integrations.git
cd integrations
node --test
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

## Explore ten device adapters

The v2 preview groups multiple readings on one device. The original v1 examples and starter still work.

| Examples | What you can try |
| --- | --- |
| [Airthings, TP-Link plugs and Philips Hue](docs/phase1.md) | Air quality, power and brightness. Simulate switching and dimming locally. |
| [Dyson, LG ThinQ, GE Appliances SmartHQ and B-hyve](docs/phase2.md) | Inspect purifier, laundry, kitchen and irrigation status. |
| [Matter sensors, thermostats and water meters](docs/phase3.md) | Compare sensor observations, heating and cooling targets and water use. |

```sh
node snapshot-v2.mjs
node preview-v2.mjs
```

Try the [interactive browser demo](demo/README.md) to switch a sample plug, dim a light and reset your changes. The [Swift and Kotlin controls](docs/controls.md) can build the same simulated commands.

These examples model readings from invented records. You provide the mapping from a source you control. They include no vendor connections or sign-in flow. See the [v2 contract](CONTRACT.md#device-snapshot-v2) and [three client previews](clients/README.md#device-snapshot-v2).

### Read a water meter with a camera

Use [the dial reader](docs/dial.md) to find the position of a red or dark needle on a light face. With a fixed camera view, a known volume per turn and timed frames, [the stream example](docs/meter-stream.md) estimates litres per minute. It accepts decoded pixels from any source. Keep recordings and calibration files local. Test with invented data before trying an estimate and check the dial yourself. An unreadable sample reports unknown.

## Build one with your agent

Open this repository in your coding tool and give it the following task.

> Read AGENTS.md. Create a fictional Acorn switch provider with a nested power reading. Add online, offline and missing-reading examples. Check that a simulated command changes only the intended device. Run the tests and show the preview. Keep the three clients unchanged.

To do this by hand, run one starter command.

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
