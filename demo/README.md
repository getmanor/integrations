# Browser preview

With Python 3 installed, run a local static server from the repository root.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [the preview](http://127.0.0.1:8000/demo/) in a browser. The page loads the
kit's local ES modules and sample rows. It needs no packages or external
services. Use a supported Hue or TP-Link control to update its example and
select **Reset examples** to restore all original readings.
