# Security

Use invented data for demos, tests and contributions. The kit imports ordinary local JavaScript. Inspect any change before running it and use a disposable environment without personal files, credentials or access to home devices when evaluating outside contributions.

Please report suspected security issues privately through the [MANOR website](https://mymanor.click) using its contact option. Keep sensitive details out of public issues. Share a minimal fictional example and the revision you tested. Never send passwords, private keys or information about a household.

## Live host

Only run the optional [host](docs/live.md) on a trusted machine with devices you own or administer. Keep the local file outside the checkout, in a private directory with file mode 0600. Never serve it with the web example. A device fingerprint helps detect a different device at an address. It does not authenticate a device or encrypt the legacy protocol. Keep the LAN isolated and the MediaMTX control interface local. The host application must enforce user permissions, bind one home at a time and review any third-party extension before loading it.
