import test from 'node:test'
import assert from 'node:assert/strict'
import { present } from './web-preview.mjs'

const base = { provider: 'demo', id: '1', name: 'Room' }
const sensor = { ...base, capability: 'temperature', state: 'available' }
const preview = device => present({ schemaVersion: 1, devices: [device] })[0]

test('only on and off switches are enabled', () => {
  for (const state of ['on', 'off', 'unknown', 'offline']) {
    const control = ['on', 'off'].includes(state) ? 'enabled' : 'disabled'
    assert.equal(preview({ ...base, capability: 'switch', state }), `demo/1 | Room | ${state} | ${control}`)
  }
})

test('temperatures always have one decimal and hide stale readings', () => {
  for (const [celsiusTenths, expected] of [[-1000, '-100.0'], [-1, '-0.1'], [215, '21.5'], [2000, '200.0']]) {
    assert.equal(preview({ ...sensor, celsiusTenths }), `demo/1 | Room | ${expected} °C | read-only`)
  }
  for (const state of ['offline', 'unknown']) {
    assert.equal(preview({ ...sensor, state, celsiusTenths: 215 }), `demo/1 | Room | ${state} | read-only`)
  }
})

test('rejects invalid snapshots and readings', () => {
  assert.throws(() => present({ schemaVersion: '1', devices: [] }))
  for (const celsiusTenths of [undefined, null, true, '1', 1.5, -1001, 2001, NaN]) {
    assert.throws(() => preview({ ...sensor, celsiusTenths }))
  }
  for (const fields of [{ capability: 'other' }, { capability: 'switch' }, { state: 'on' }, { id: 1 }, { name: 'a\nb' }]) {
    assert.throws(() => preview({ ...sensor, celsiusTenths: 0, ...fields }))
  }
})
