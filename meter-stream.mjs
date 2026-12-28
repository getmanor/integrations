import {constants} from 'node:fs'
import {open} from 'node:fs/promises'
import {pipeline} from 'node:stream/promises'
import {readDial, trackDial} from './dial.mjs'
import {mapDevice} from './devices.mjs'

const MAX_CONFIG_BYTES = 4096
const MAX_FRAME_BYTES = 16 * 1024 * 1024
const configKeys = ['cx', 'cy', 'direction', 'fps', 'height', 'litresPerTurn', 'needle', 'radius', 'width']

async function loadConfig(path) {
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK)
  const chunks = []
  try {
    if (!(await file.stat()).isFile()) throw new Error('Calibration must be a JSON file')
    for await (const chunk of file.createReadStream({end: MAX_CONFIG_BYTES, autoClose: false})) {
      chunks.push(chunk)
    }
  } finally {
    await file.close()
  }
  const data = Buffer.concat(chunks)
  if (data.length > MAX_CONFIG_BYTES) throw new Error('Calibration exceeds 4096 bytes')
  let config
  try {
    config = JSON.parse(data.toString('utf8'))
  } catch {
    throw new Error('Calibration is invalid JSON')
  }
  if (!config || Array.isArray(config) || typeof config !== 'object' ||
      Object.keys(config).length !== configKeys.length || !configKeys.every(key => Object.hasOwn(config, key))) {
    throw new Error('Calibration requires cx, cy, radius, needle, width, height, fps, direction and litresPerTurn')
  }
  const {width, height, fps, cx, cy, radius, needle, direction, litresPerTurn} = config
  if (![width, height].every(size => Number.isSafeInteger(size) && size >= 1 && size <= 4096) ||
      width * height * 4 > MAX_FRAME_BYTES) {
    throw new Error('Expected dimensions up to 4096 × 4096 and at most 16 MiB per RGBA frame')
  }
  if (![cx, cy, radius].every(Number.isFinite) || radius < 16 ||
      cx - radius < 0 || cy - radius < 0 || cx + radius > width - 1 || cy + radius > height - 1 ||
      (needle !== 'red' && needle !== 'dark')) {
    throw new Error('Expected a contained dial with radius at least 16 pixels and a red or dark needle')
  }
  if (!Number.isFinite(fps) || fps < 0.1 || fps > 60 ||
      !Number.isFinite(litresPerTurn) || litresPerTurn <= 0 || litresPerTurn > 1_000_000 ||
      (direction !== 1 && direction !== -1)) {
    throw new Error('Expected 0.1–60 fps, 0–1,000,000 litres per turn (exclusive of zero), and direction 1 or -1')
  }
  return config
}

async function* frames(source, bytesPerFrame) {
  const frame = Buffer.alloc(bytesPerFrame)
  let used = 0
  for await (const chunk of source) {
    let offset = 0
    while (offset < chunk.length) {
      const length = Math.min(bytesPerFrame - used, chunk.length - offset)
      chunk.copy(frame, used, offset, offset + length)
      offset += length
      used += length
      if (used === bytesPerFrame) {
        yield frame
        used = 0
      }
    }
  }
  if (used !== 0) throw new Error(`Truncated RGBA frame: received ${used} of ${bytesPerFrame} bytes`)
}

async function* readings(source, config) {
  const {width, height, fps, litresPerTurn, direction} = config
  const stepMs = 1000 / fps
  // Allow for floating-point roundoff at consecutive sample boundaries.
  const tracking = {litresPerTurn, direction, maxGapMs: stepMs * 1.01}
  let previous = null
  let index = 0
  for await (const data of frames(source, width * height * 4)) {
    const current = {...readDial({width, height, data}, config), timeMs: index * stepMs}
    const sample = trackDial(previous, current, tracking)
    previous = current
    index++
    const device = mapDevice('watermeter', {
      id: 'dial',
      name: 'Water meter',
      flowLitresPerMinute: sample?.flowLitresPerMinute,
      confidence: sample?.confidence,
    })
    yield JSON.stringify(device) + '\n'
  }
}

try {
  if (process.argv.length !== 3) throw new Error('Usage: node meter-stream.mjs calibration.json')
  const config = await loadConfig(process.argv[2])
  await pipeline(process.stdin, source => readings(source, config), process.stdout)
} catch (error) {
  process.stderr.write(`meter-stream: ${error.message}\n`)
  process.exitCode = 1
}
