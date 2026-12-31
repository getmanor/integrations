# Contributing

Start with [the contract](CONTRACT.md). Write a focused adapter using original, invented data. Use a draft pull request and include the preview output, what you tested, and known gaps. If an agent helped, review its changes before submission. Only submit material you have the right to share under the [Apache License 2.0](LICENSE).

Tests should show the difference between an offline device and a connected device with missing data. Use the same local ID as another provider in one test to demonstrate correct routing. Verify that denied commands leave the original data unchanged.

For a new device capability, first open an issue with a proposed data example, how an unavailable device should appear, and what actions a user can take. New controls need designs for all three clients. Do not include vendor SDKs, real account exports, private endpoints, captured credentials or home data.

The development kit is separate from the MANOR release process. Merging an example here does not install it for customers.

Keep live transports in [live/](live/) and make them opt-in. Tests use synthetic device responses. Exercise the failure cases without contacting hardware. Changes to live control should include a readback test, a mismatched-device test and a check that the command cannot run twice after a lost reply.
