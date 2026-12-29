# Example home

From the project root, use a local static server. For example, with Python 3 installed, run

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [the example home](http://127.0.0.1:8000/demo/). Switch on the fan or dim the desk light. Select **View shared snapshot** to inspect the exact readings for the two [TP-Link](../docs/tplink.md) controls, the unavailable lamp and the two [cameras](../docs/camera.md). Only the simulated plug and light accept commands.

**Reset examples** or refresh the page to restore the original values. Everything stays in memory. No vendor, recording, device or cloud service participates.

## Preview a new adapter

Register a local adapter in the `adapters` array in [devices.mjs](../devices.mjs). Reload the page. The adapter's examples appear under its provider ID in a read-only section and in the shared snapshot. The same local device ID can appear under different providers. Keep an adapter's own IDs unique.
