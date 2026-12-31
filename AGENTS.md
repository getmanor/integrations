# Building a device adapter

Work entirely from this checkout with invented data. Use Node 22 or newer. The examples need no packages, sign-in, network, hardware or changes to any other project.

1. Read CONTRACT.md and a similar example in providers/. Run node --test to establish the baseline.
2. Use node create.mjs with a new lowercase provider ID and either switch or temperature. Register the new module explicitly in catalog.mjs.
3. Map synthetic raw device data into the shared format. Keep functions pure. Test an offline device with a stale value, a missing reading, and two devices with distinct stable IDs.
4. For switches, confirm a simulated change by reading the new row back. Reject writes to unavailable devices. Keep temperature sensors read-only.
5. Add tests under tests/. Leave existing clients unchanged when adding a brand to an existing capability. New capabilities require a separate design discussion.
6. Run node --test and node preview.mjs. Report which cases were simulated, the files changed, and any remaining limitations.

Keep samples small and original. Do not add credentials, real device identifiers, install hooks or automation workflows. Keep network requests and dependencies out of adapters, clients and examples. Never publish or submit changes on the user's behalf without their explicit instruction.

For a device with multiple readings, follow [the v2 contract](CONTRACT.md#device-snapshot-v2). Start with [TP-Link](adapters/tplink.mjs) or [camera status](adapters/camera.mjs). Export an ID, invented examples and a pure reader. Register the module explicitly in devices.mjs. Test known zero and false values, unknown data, stable identity, disconnection and stale samples. New adapters are read-only by default. Keep v1 intact. Run node --test and node preview-v2.mjs. Use node snapshot-v2.mjs to inspect shared data.

## Opt-in local host

Keep all device I/O under [live/](live/) and separate from the demo. Read [the host contract](docs/live.md) before changing it. Never contact real hardware in tests or infer authority from a client command. Keep configuration files outside the checkout. For the optional Python worker run `python3 -B -m unittest discover -s tests`. Use mocked transports to test both readings and write confirmation. Document the exact hardware and firmware limits. Do not claim physical verification from synthetic tests.
