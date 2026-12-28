# Estimate water flow from a local clip

The meter stream reads packed RGBA frames from stdin and writes one JSON object
per complete frame to stdout. Use a local recording or feed frames from a
decoder you already operate. The CLI uses the kit's dial and water meter
adapters. It runs without a camera connection or credentials.

Save the calibration below as `calibration.json`. The example assumes a
96 × 96 decoded crop with the dial centered at pixel (48, 48). Adjust the
crop and calibration against a still of your own meter before calculating flow.

```json
{
  "width": 96,
  "height": 96,
  "fps": 2,
  "cx": 48,
  "cy": 48,
  "radius": 40,
  "needle": "red",
  "direction": 1,
  "litresPerTurn": 36
}
```

- `width` and `height` describe the decoded frames, including any crop or
  resize. Each dimension is a positive integer up to 4096. The frame may
  contain at most 16 MiB, including all four bytes per pixel.
- `cx`, `cy` and `radius` are in decoded pixels. The entire circle must
  fit inside the frame and the radius must be at least 16 pixels. Use
  `red` for a red needle or `dark` for a dark needle against a light dial.
- `fps` is the fixed sample rate in frames per second, from 0.1 through 60.
  `direction` is 1 for clockwise or -1 for counterclockwise motion as seen
  in the frames. `litresPerTurn` is the meter's scale for one full needle
  revolution and must be greater than zero and at most 1,000,000.
- The JSON file must be 4096 bytes or smaller, with exactly these fields.

For example, use FFmpeg to crop a local file and supply frames at 2 fps.
Set the final two crop parameters to the top-left pixel of the crop in
the source video. The example uses (0, 0).

```sh
set -o pipefail
ffmpeg -hide_banner -loglevel error -i ./clip.mp4 -map 0:v:0 \
  -vf 'fps=2,crop=96:96:0:0' -pix_fmt rgba -f rawvideo pipe:1 |
  node meter-stream.mjs ./calibration.json > ./readings.jsonl
```

With another decoder, send tightly packed R, G, B and A bytes in row
order, starting at the top-left. Include no frame headers, stride padding
or timestamps. Every frame is exactly `width * height * 4` bytes. The
CLI supports chunked input, applies output backpressure and exits with a
nonzero status for a partial frame at EOF. Lines already emitted still
describe complete frames.

## Interpret the readings

Each JSON line contains a `watermeter` v2 device named `Water meter`, with
ID `dial`. Look for the `flowLitresPerMinute` reading. It measures average
flow over the preceding frame interval. The first frame, an unreadable
needle, and an ambiguous change yield an `unknown` reading with no value.
A zero flow value requires two usable samples with the same measured
angle. An unreadable frame breaks the chain, so the next usable frame
provides a new starting point. `totalLitres` remains `unknown` because the
stream has no absolute meter baseline.

Sample time comes from counting frames at the configured rate. Dropped,
duplicated or unevenly timed frames can bias the estimate. The raw input
carries no metadata to detect them. FFmpeg can resample a variable-rate
clip, but repeated frames or gaps in the source still affect the result.
The dial tracker accepts forward changes under 180° between samples.
One or more full turns can look like a small step. Pick a sample rate
that keeps the fastest expected movement well below a half turn per
interval. Glare, camera movement, occlusion and similar-looking markings
can also affect the angle estimate.

Run the synthetic CLI tests with `node --test tests/meter-stream.test.mjs`.
