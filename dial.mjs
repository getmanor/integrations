const MIN_CONFIDENCE = 0.8
const STEPS = 360
const RADIANS_PER_DEGREE = Math.PI / 180
const ANGULAR_EXCLUSION = 12
const RADIAL_SAMPLES = 24
const MIN_RADIUS = 16

function angularDistance(first, second) {
  const distance = Math.abs(first - second)
  return Math.min(distance, STEPS - distance)
}

function brightness(data, offset) {
  return (54 * data[offset] + 183 * data[offset + 1] + 19 * data[offset + 2]) / 256
}

/**
 * Read one calibrated dial in a decoded RGBA frame.
 * Confidence measures radial support and is not a calibrated probability.
 */
export function readDial({width, height, data}, {cx, cy, radius, needle}) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0 ||
      !(data instanceof Uint8ClampedArray || data instanceof Uint8Array) ||
      !Number.isSafeInteger(width * height * 4) || data.length !== width * height * 4) {
    throw new TypeError('Expected a decoded RGBA frame')
  }
  if (![cx, cy, radius].every(Number.isFinite) || radius <= 0 ||
      (needle !== 'red' && needle !== 'dark')) {
    throw new TypeError('Expected a finite dial center, a positive radius and a red or dark needle')
  }
  if (radius < MIN_RADIUS || cx - radius < 0 || cy - radius < 0 ||
      cx + radius > width - 1 || cy + radius > height - 1) {
    return {angle: null, confidence: 0}
  }

  const offset = (x, y) => 4 * (Math.round(y) * width + Math.round(x))
  const sideDistance = Math.max(2, radius * 0.07)

  function matches(x, y, sideX, sideY) {
    const center = offset(x, y)
    if (data[center + 3] < 220) return false
    if (needle === 'red') {
      const red = data[center]
      return red >= 75 && red - Math.max(data[center + 1], data[center + 2]) >= 38
    }
    const left = offset(x - sideX, y - sideY)
    const right = offset(x + sideX, y + sideY)
    if (data[left + 3] < 220 || data[right + 3] < 220) return false
    const centerBrightness = brightness(data, center)
    return centerBrightness <= 145 &&
      Math.min(brightness(data, left), brightness(data, right)) - centerBrightness >= 45
  }

  const scores = new Float64Array(STEPS)
  for (let angle = 0; angle < STEPS; angle++) {
    const radians = angle * RADIANS_PER_DEGREE
    const x = Math.sin(radians)
    const y = -Math.cos(radians)
    const sideX = -y * sideDistance
    const sideY = x * sideDistance
    let inner = 0
    let middle = 0
    let outer = 0
    for (let sample = 0; sample < RADIAL_SAMPLES; sample++) {
      const distance = radius * (0.30 + 0.52 * sample / (RADIAL_SAMPLES - 1))
      if (matches(cx + x * distance, cy + y * distance, sideX, sideY)) {
        if (sample < 8) inner++
        else if (sample < 16) middle++
        else outer++
      }
    }
    // A short counterweight or outer dial marking cannot supply all three bands.
    if (inner >= 6 && middle >= 6 && outer >= 6) {
      scores[angle] = (inner + middle + outer) / RADIAL_SAMPLES
    }
  }

  const peak = scores.indexOf(Math.max(...scores))
  const support = scores[peak]
  if (support < MIN_CONFIDENCE) return {angle: null, confidence: support}

  // A distinct radial trace is ambiguous even when it is close to the peak.
  for (const direction of [-1, 1]) {
    let gap = 0
    for (let distance = 1; distance <= STEPS / 2; distance++) {
      const score = scores[(peak + direction * distance + STEPS) % STEPS]
      if (score < 0.75) gap++
      else {
        if (gap >= 3 || distance > ANGULAR_EXCLUSION) return {angle: null, confidence: 0}
        gap = 0
      }
    }
  }

  let weightedOffset = 0
  let weight = 0
  for (let angle = 0; angle < STEPS; angle++) {
    const distance = angularDistance(angle, peak)
    const score = scores[angle]
    if (distance <= 6 && score >= MIN_CONFIDENCE) {
      const signedOffset = (angle - peak + 540) % STEPS - 180
      weightedOffset += signedOffset * score
      weight += score
    }
  }

  const angle = (peak + weightedOffset / weight + STEPS) % STEPS
  return {angle, confidence: support}
}

/**
 * Estimate the net forward movement and average flow between two timed samples.
 */
export function trackDial(previous, current, {litresPerTurn, direction, maxGapMs}) {
  if (!Number.isFinite(litresPerTurn) || litresPerTurn <= 0 ||
      (direction !== 1 && direction !== -1) ||
      !Number.isFinite(maxGapMs) || maxGapMs <= 0) {
    throw new TypeError('Expected positive litresPerTurn and maxGapMs and direction 1 or -1')
  }
  const usable = observation => observation && Number.isFinite(observation.angle) &&
    observation.angle >= 0 && observation.angle < 360 &&
    Number.isFinite(observation.confidence) && observation.confidence >= MIN_CONFIDENCE &&
    observation.confidence <= 1 && Number.isFinite(observation.timeMs)

  if (!usable(previous) || !usable(current)) return null
  const gap = current.timeMs - previous.timeMs
  if (gap <= 0 || gap > maxGapMs) return null

  const rawDelta = direction * (current.angle - previous.angle)
  const degrees = rawDelta < 0 ? rawDelta + 360 : rawDelta
  if (degrees >= 180) return null
  const deltaLitres = degrees / 360 * litresPerTurn
  const flowLitresPerMinute = deltaLitres / (gap / 60_000)
  if (!Number.isFinite(flowLitresPerMinute)) return null
  return {deltaLitres, flowLitresPerMinute, confidence: Math.min(previous.confidence, current.confidence)}
}
