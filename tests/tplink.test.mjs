import assert from 'node:assert/strict'
import test from 'node:test'
import {examples, provider, read, simulate} from '../adapters/tplink.mjs'

const [plug, offline, lamp] = examples
const power = value => ({key: 'power', value})
const brightness = value => ({key: 'brightness', value})

test('both plug shapes remain power-only and relay takes precedence', () => {
  assert.equal(provider, 'tplink')
  assert.deepEqual(examples.slice(0, 3).map(row => read(row).id), ['plug-a', 'plug-b', 'light-a'])
  assert.deepEqual(read(plug).readings, [{key: 'power', kind: 'boolean', state: 'available', value: false}])
  assert.deepEqual(read(offline).readings, [{key: 'power', kind: 'boolean', state: 'offline'}])
  assert.throws(() => simulate(offline, power(true)))
  const fixed = {...offline, status: 'online'}
  const mixed = {...plug, light_state: lamp.light_state}
  for (const row of [plug, fixed, mixed]) {
    assert.equal(read(row).readings.length, 1)
    assert.throws(() => simulate(row, brightness(20)))
    const value = !read(row).readings[0].value
    assert.equal(read(simulate(row, power(value))).readings[0].value, value)
  }
})

test('changes confirm independently and omit unrelated fields without mutating inputs', () => {
  const row = {...lamp, extra: 'unused', light_state: {...lamp.light_state, extra: 'unused'}}
  const before = structuredClone(row)
  const command = power(false)
  const off = simulate(row, command)
  assert.deepEqual(off, {...lamp, light_state: {on_off: 0, brightness: 60}})
  assert.deepEqual(read(row), {
    id: 'light-a', name: 'Desk light',
    readings: [
      {key: 'power', kind: 'boolean', state: 'available', value: true},
      {key: 'brightness', kind: 'number', unit: '%', state: 'available', value: 60},
    ],
  })
  for (const value of [1, 37, 100]) {
    const adjusted = simulate(off, brightness(value))
    assert.deepEqual(read(adjusted).readings.map(item => item.value), [false, value])
    assert.deepEqual(read(simulate(adjusted, power(true))).readings.map(item => item.value), [true, value])
  }
  assert.equal(off.light_state.brightness, 60)
  assert.deepEqual(row, before)
  assert.deepEqual(command, power(false))
})

test('connection and freshness suppress cached values and block both commands', () => {
  for (const [fields, state] of [
    [{status: 'offline', online: true, stale: true}, 'offline'],
    [{online: false}, 'offline'],
    [{stale: true}, 'stale'],
    [{status: undefined}, 'unknown'],
    [{stale: 'true'}, 'unknown'],
    [{online: 1}, 'unknown'],
    [{status: 'pending', online: true}, 'unknown'],
  ]) {
    const row = {...lamp, ...fields}
    for (const reading of read(row).readings) {
      assert.equal(reading.state, state)
      assert.ok(!Object.hasOwn(reading, 'value'))
    }
    assert.throws(() => simulate(row, power(false)))
    assert.throws(() => simulate(row, brightness(50)))
  }
})

test('invalid samples and requests cannot manufacture a writable reading', () => {
  for (const value of [0, -1, 101, 5.5, '50', true, null, undefined, NaN, Infinity]) {
    const row = {...lamp, light_state: {on_off: 0, brightness: value}}
    assert.deepEqual(read(row).readings[1], {key: 'brightness', kind: 'number', unit: '%', state: 'unknown'})
    assert.throws(() => simulate(row, brightness(50)))
    assert.throws(() => simulate(lamp, brightness(value)))
  }
  const missing = {...lamp, light_state: {brightness: 50}}
  assert.equal(read(missing).readings[0].state, 'unknown')
  assert.throws(() => simulate(missing, power(true)))
  for (const command of [power(1), power('false'), null, {}, {key: 'colour', value: 20}]) {
    assert.throws(() => simulate(lamp, command))
  }
})
