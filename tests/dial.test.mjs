import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readDial, trackDial} from '../dial.mjs'

const charcoal = [45, 49, 52]
const red = [172, 37, 28]
const pale = [230, 224, 213]
const mark = [49, 57, 65]

function fixture(radius, pointers) {
  const width = Math.ceil(radius * 2 + 10)
  const height = width + 2
  const cx = width / 2 - 0.25
  const cy = height / 2 - 0.75
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x - cx
      const dy = y - cy
      const radial = Math.hypot(dx, dy) / radius
      const bearing = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360
      let color = pale

      const tickDistance = Math.abs(bearing - Math.round(bearing / 30) * 30)
      if ((radial > 0.86 && radial <= 1 && tickDistance < 2) ||
          (radial > 0.60 && radial < 0.69 && tickDistance < 5) ||
          radial < 0.13) color = mark

      for (const [angle, length, ink, start = -0.27] of pointers) {
        const radians = angle * Math.PI / 180
        const along = (dx * Math.sin(radians) - dy * Math.cos(radians)) / radius
        const across = Math.abs(dx * Math.cos(radians) + dy * Math.sin(radians))
        if (along >= start && along <= length && across <= Math.max(1, radius * 0.025)) color = ink
      }
      data.set([...color, 255], (y * width + x) * 4)
    }
  }
  return {frame: {width, height, data}, calibration: {cx, cy, radius}}
}

function error(found, expected) {
  return Math.abs((found - expected + 540) % 360 - 180)
}

for (const [needle, ink] of [['red', red], ['dark', charcoal]]) {
  test(`reads a ${needle} needle at different scales and bearings`, () => {
    for (const radius of [16, 28, 78]) {
      for (const angle of [0, 35, 87, 146, 180, 243, 301, 359]) {
        const {frame, calibration} = fixture(radius, [[angle, 0.85, ink]])
        const result = readDial(frame, {...calibration, needle})
        assert.ok(result.angle !== null && error(result.angle, angle) < 4, JSON.stringify({radius, angle, result}))
        assert.ok(result.confidence >= 0.8)
      }
    }
  })
}

test('rejects dial markings, a short needle and duplicate or competing needles', () => {
  const scenarios = [
    [],
    [[17, 0.64, red]],
    [[58, 0.85, red], [216, 0.85, red]],
    [[93, 0.85, charcoal], [113, 0.85, charcoal]],
    [[93, 0.85, red], [102, 0.85, red]],
  ]
  for (const pointers of scenarios) {
    const {frame, calibration} = fixture(36, pointers)
    for (const needle of ['red', 'dark']) {
      const result = readDial(frame, {...calibration, needle})
      assert.equal(result.angle, null)
      assert.ok(result.confidence < 0.8)
    }
  }
})

test('rejects opaque dark and transparent backgrounds, weak contrast and cropped dials', () => {
  const aligned = fixture(31, [[90, 0.85, [215, 215, 215]]])
  const options = {...aligned.calibration, needle: 'dark'}
  assert.equal(readDial(aligned.frame, options).angle, null)
  aligned.frame.data.fill(0)
  assert.equal(readDial(aligned.frame, options).angle, null)
  for (let i = 3; i < aligned.frame.data.length; i += 4) aligned.frame.data[i] = 255
  assert.equal(readDial(aligned.frame, options).angle, null)

  const {frame, calibration} = fixture(31, [[90, 0.85, red]])
  assert.deepEqual(readDial(frame, {...calibration, cx: 10, needle: 'red'}), {angle: null, confidence: 0})
  const bytes = new Uint8Array(frame.data)
  assert.notEqual(readDial({...frame, data: bytes}, {...calibration, needle: 'red'}).angle, null)
})

test('validates frame layout and calibration', () => {
  const {frame, calibration} = fixture(16, [])
  const options = {...calibration, needle: 'red'}
  assert.throws(() => readDial({...frame, width: 2}, options), TypeError)
  assert.throws(() => readDial({...frame, data: new Uint16Array(frame.data.length)}, options), TypeError)
  assert.throws(() => readDial(frame, {...options, radius: Infinity}), TypeError)
  assert.throws(() => readDial(frame, {...options, needle: 'orange'}), TypeError)
})

const options = {litresPerTurn: 36, direction: 1, maxGapMs: 2_000}
const observation = (angle, timeMs, confidence = 1) => ({angle, timeMs, confidence})

test('estimates average flow over clockwise and counterclockwise wraps', () => {
  const expected = {deltaLitres: 2, flowLitresPerMinute: 60, confidence: 0.8}
  assert.deepEqual(trackDial(observation(350, 0, 0.8), observation(10, 2_000), options), expected)
  assert.deepEqual(trackDial(observation(10, 0), observation(350, 2_000, 0.8),
    {...options, direction: -1}), expected)
  assert.deepEqual(trackDial(observation(10, 0), observation(10, 2_000), options),
    {deltaLitres: 0, flowLitresPerMinute: 0, confidence: 1})
})

test('rejects missing, uncertain, reverse, ambiguous or distant samples', () => {
  const previous = observation(0, 100)
  for (const current of [
    null, observation(null, 200), observation(360, 200), observation(10, 200, 0.79),
    observation(10, 200, 1.01), observation(350, 200), observation(180, 200),
    observation(190, 200), observation(10, 100), observation(10, 99), observation(10, 2_101),
  ]) assert.equal(trackDial(previous, current, options), null)
  assert.throws(() => trackDial(previous, observation(10, 200), {...options, direction: 0}), TypeError)
})
