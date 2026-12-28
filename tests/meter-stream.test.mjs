import assert from 'node:assert/strict'
import {spawn, spawnSync} from 'node:child_process'
import {once} from 'node:events'
import {mkdtemp, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createInterface} from 'node:readline'
import test from 'node:test'
import {fileURLToPath} from 'node:url'

const cli = fileURLToPath(new URL('../meter-stream.mjs', import.meta.url))
const config = {
  width: 96, height: 96, fps: 2, cx: 48, cy: 48, radius: 40,
  needle: 'red', direction: 1, litresPerTurn: 36,
}

function frame(degrees) {
  const {width, height, cx, cy, radius} = config
  const pixels = Buffer.alloc(width * height * 4, 255)
  if (degrees === null) return pixels
  const angle = degrees * Math.PI / 180
  const vx = Math.sin(angle)
  const vy = -Math.cos(angle)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x - cx
      const dy = y - cy
      const distance = dx * vx + dy * vy
      if (distance >= 0 && distance <= radius * 0.9 && Math.abs(dx * vy - dy * vx) < 1.5) {
        const offset = (y * width + x) * 4
        pixels[offset + 1] = 0
        pixels[offset + 2] = 0
      }
    }
  }
  return pixels
}

async function calibration(t, content = JSON.stringify(config)) {
  const dir = await mkdtemp(join(tmpdir(), 'meter-stream-'))
  t.after(() => rm(dir, {recursive: true, force: true}))
  const path = join(dir, 'calibration.json')
  await writeFile(path, content)
  return path
}

function reading(device, key) {
  return device.readings.find(item => item.key === key)
}

test('streams devices with measured, stationary and unknown intervals', async t => {
  const path = await calibration(t)
  const angles = [350, 20, 20, null, 35, 65, 35]
  const result = spawnSync(process.execPath, [cli, path], {
    input: Buffer.concat(angles.map(frame)), encoding: 'utf8',
  })
  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stderr, '')
  const devices = result.stdout.trimEnd().split('\n').map(line => JSON.parse(line))
  assert.equal(devices.length, angles.length)
  for (const device of devices) {
    assert.equal(device.provider, 'watermeter')
    assert.equal(device.id, 'dial')
    assert.equal(device.name, 'Water meter')
    assert.deepEqual(reading(device, 'totalLitres'), {
      key: 'totalLitres', kind: 'number', state: 'unknown', unit: 'L',
    })
  }
  const flows = devices.map(device => reading(device, 'flowLitresPerMinute'))
  assert.deepEqual(flows.map(flow => flow.state),
    ['unknown', 'available', 'available', 'unknown', 'unknown', 'available', 'unknown'])
  assert.ok(Math.abs(flows[1].value - 360) < 50)
  assert.equal(flows[2].value, 0)
  assert.ok(Math.abs(flows[5].value - 360) < 50)
  for (const flow of flows.filter(item => item.state === 'unknown')) {
    assert.equal(Object.hasOwn(flow, 'value'), false)
  }
})

test('reassembles chunks and reports a partial frame at EOF', {timeout: 5000}, async t => {
  const path = await calibration(t)
  const child = spawn(process.execPath, [cli, path])
  t.after(() => child.kill())
  const closed = once(child, 'close')
  let stderr = ''
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk })
  const output = createInterface({input: child.stdout})
  const lines = output[Symbol.asyncIterator]()
  const pixels = frame(90)
  child.stdin.write(pixels.subarray(0, 5))
  child.stdin.write(pixels.subarray(5))
  // A complete frame is emitted while stdin is still open.
  const first = await lines.next()
  assert.equal(first.done, false)
  assert.equal(JSON.parse(first.value).provider, 'watermeter')
  child.stdin.end(pixels.subarray(0, 7))
  const [status] = await closed
  assert.equal(status, 1)
  assert.match(stderr, /Truncated RGBA frame: received 7 of \d+ bytes/)
  assert.equal((await lines.next()).done, true)
})

test('rejects invalid calibration and enforces config and frame sizes', async t => {
  for (const [content, diagnostic] of [
    ['{', /invalid JSON/],
    [' '.repeat(4097), /exceeds 4096 bytes/],
    [JSON.stringify({...config, width: 4096, height: 4096}), /16 MiB/],
    [JSON.stringify({...config, cy: 10}), /contained dial/],
    [JSON.stringify({...config, fps: 0}), /0.1–60 fps/],
    [JSON.stringify({...config, direction: 0}), /direction/],
    [JSON.stringify({...config, extra: false}), /Calibration requires/],
  ]) {
    const result = spawnSync(process.execPath, [cli, await calibration(t, content)], {
      input: '', encoding: 'utf8',
    })
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    assert.match(result.stderr, diagnostic)
  }
})
