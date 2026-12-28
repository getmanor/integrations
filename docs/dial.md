# Reading a water meter dial

Import `readDial` and `trackDial` from `dial.mjs` in a browser or Node.
Supply an already decoded frame as `{width, height, data}`. The data must be
a `Uint8ClampedArray` or `Uint8Array` with exactly four RGBA bytes per pixel.

`readDial(frame, {cx, cy, radius, needle})` uses calibration in frame pixels.
Place `cx` and `cy` on the hub and measure `radius` from the hub to the outer
tick ring. Keep the whole ring in frame with a radius of at least 16 pixels.
Use `needle: 'red'` for a saturated red hand or `needle: 'dark'` for a
charcoal hand against a light dial face. The camera should face the dial
head-on, with the image oriented so the top corresponds to 12 o'clock.

The reader looks for a contrasting radial line that reaches from roughly
0.3 to 0.8 times the calibrated radius. Tick marks and short counterweights
normally cover less of that span. It returns `{angle, confidence}`, with the
angle in clockwise degrees from 12 o'clock. Insufficient contrast or
coverage, a competing radial line, and a cropped dial yield a null angle.
Confidence measures pixel support on the sampled line. The threshold for
returning an angle is 0.8. Invalid frame layout or calibration values throw
`TypeError`.

Use stable lighting and enough resolution to separate the hand from printed
markings. Reflections, a shifted calibration, two overlapping hands or a
long printed line along the same span can make the dial unreliable. The
reader was tested with synthetic frames and needs validation on each physical
meter and camera setup.

## Estimating average flow

Pass two readings with capture timestamps in milliseconds to
`trackDial(previous, current, {litresPerTurn, direction, maxGapMs})`. Each
observation has `angle`, `confidence` and `timeMs`. Set `direction` to `1`
for a clockwise dial or `-1` for a counterclockwise dial, and obtain
`litresPerTurn` from the meter's scale.

The tracker returns `{deltaLitres, flowLitresPerMinute, confidence}` with
the average flow over the interval. It uses the lower of the two reading
confidences. Valid equal angles with increasing timestamps give zero flow.
It returns null for missing or uncertain observations, duplicate or
out-of-order timestamps, intervals larger than `maxGapMs`, and apparent
reverse or half-turn-or-greater movement in the configured direction.
Invalid options throw `TypeError`.

Choose a capture interval and `maxGapMs` for which the needle travels
comfortably less than half a turn at maximum flow. For a meter with a
maximum flow of `maxFlow` litres per minute, the half-turn time in milliseconds
is `30_000 * litresPerTurn / maxFlow`. Set `maxGapMs` below that time and
allow margin for timestamp uncertainty. This bound matters even with strong
image confidence because two angles alone cannot reveal skipped full turns
or distinguish long forward movement from a short apparent reverse. Use
accepted deltas with an independently known baseline if you need an
accumulated total. One angle alone gives only a position within a turn.

Run the synthetic tests with `node --test tests/dial.test.mjs`.
