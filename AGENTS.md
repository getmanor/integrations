# Building a device adapter

Work entirely from this checkout with invented data. Use Node 22 or newer. The examples need no packages, sign-in, network, hardware or changes to any other project.

1. Read CONTRACT.md and a similar example in providers/. Run node --test to establish the baseline.
2. Use node create.mjs with a new lowercase provider ID and either switch or temperature. Register the new module explicitly in catalog.mjs.
3. Map synthetic raw device data into the shared format. Keep functions pure. Test an offline device with a stale value, a missing reading, and two devices with distinct stable IDs.
4. For switches, confirm a simulated change by reading the new row back. Reject writes to unavailable devices. Keep temperature sensors read-only.
5. Add tests under tests/. Leave existing clients unchanged when adding a brand to an existing capability. New capabilities require a separate design discussion.
6. Run node --test and node preview.mjs. Report which cases were simulated, the files changed, and any remaining limitations.

Keep samples small and original. Do not add credentials, real device identifiers, network requests, install hooks, dependencies or automation workflows. Never publish or submit changes on the user's behalf without their explicit instruction.

For a multi-reading adapter, use the v2 section of CONTRACT.md, the closest adapter in adapters/ and its linked guide. Register explicitly in devices.mjs. Keep the v1 starter and examples compatible. Use synthetic rows and test stale data, missing measurements, valid zeroes and unit conversions. Run node --test and node preview-v2.mjs. Generate dial pixels in memory for meter tests. Keep recordings, private configuration and household data out of commits.
