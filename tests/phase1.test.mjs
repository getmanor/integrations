import assert from 'node:assert/strict'
import test from 'node:test'
import * as airthings from '../adapters/airthings.mjs'
import * as tplink from '../adapters/tplink.mjs'
import * as hue from '../adapters/hue.mjs'

for (const adapter of [airthings, tplink, hue]) {
  test(`${adapter.provider} examples keep stable, distinct IDs and valid readings`, () => {
    const devices = adapter.examples.map(row => adapter.read(structuredClone(row)))
    assert.equal(new Set(devices.map(device => device.id)).size, devices.length)
    for (const {id, readings} of devices) {
      assert.match(id, /^[a-zA-Z0-9_-]+$/)
      assert.ok(readings.length >= 1 && readings.length <= 32)
      for (const reading of readings) {
        assert.match(reading.key, /^[a-zA-Z0-9_-]+$/)
        assert.equal(Object.hasOwn(reading, 'value'), reading.state === 'available')
        if (reading.state === 'available') assert.equal(typeof reading.value, reading.kind)
      }
    }
    const [row] = adapter.examples
    assert.ok(adapter.read({...row, stale: true}).readings.every(item => item.state === 'stale'))
    assert.ok(adapter.read({...row, online: false, stale: true}).readings.every(item => item.state === 'offline'))
  })
}

test('Airthings preserves zero, maps PM2.5 aliases, and flags malformed or empty samples', () => {
  const row = {id: 'air-a', name: 'Studio', data: {pm2_5: 0, temp: Infinity, co2: null, humidity: '52'}}
  assert.deepEqual(airthings.read(row).readings, [
    {key: 'temp', kind: 'number', state: 'unknown', unit: '°C'},
    {key: 'humidity', kind: 'number', state: 'unknown', unit: '%'},
    {key: 'co2', kind: 'number', state: 'unknown', unit: 'ppm'},
    {key: 'pm25', kind: 'number', state: 'available', value: 0, unit: 'µg/m³'},
  ])
  assert.deepEqual(airthings.read({...row, data: {}}).readings, [
    {key: 'sample', kind: 'text', state: 'unknown'},
  ])
})

test('Airthings rejects impossible samples while retaining valid values and their units', () => {
  const [example] = airthings.examples
  const malformed = airthings.read({...example, data: {
    temp: -274, humidity: 101, battery: -1, co2: -1, voc: -1, pressure: -1, radon: -1, pm1: -1, pm25: -1,
  }})
  assert.equal(malformed.readings.length, 9)
  assert.ok(malformed.readings.every(item => item.state === 'unknown' && !Object.hasOwn(item, 'value')))
  const current = airthings.read({...example, data: {
    temp: -4.5, humidity: 100, battery: 0, co2: 510, pressure: 1012.6, pm25: 7.5,
  }})
  assert.deepEqual(current.readings.map(item => [item.key, item.value, item.unit]), [
    ['temp', -4.5, '°C'], ['humidity', 100, '%'], ['co2', 510, 'ppm'],
    ['pressure', 1012.6, 'hPa'], ['pm25', 7.5, 'µg/m³'], ['battery', 0, '%'],
  ])
})

test('TP-Link simulates both relay shapes and rejects unresolved or invalid commands', () => {
  const relay = tplink.examples[0]
  const dimmer = {deviceId: 'plug-d', alias: 'Dimmer', online: true, light_state: {on_off: 1}}
  assert.equal(tplink.read(relay).readings[0].value, false)
  assert.equal(tplink.read(tplink.simulate(relay, {key: 'power', value: true})).readings[0].value, true)
  assert.equal(tplink.read(tplink.simulate(dimmer, {key: 'power', value: false})).readings[0].value, false)
  assert.equal(dimmer.light_state.on_off, 1)
  assert.equal(tplink.read({...relay, relay_state: 2}).readings[0].state, 'unknown')
  assert.equal(tplink.read({...relay, status: 'offline', online: true}).readings[0].state, 'offline')
  const command = {key: 'power', value: true}
  assert.throws(() => tplink.simulate({...relay, stale: true}, command))
  assert.throws(() => tplink.simulate({...relay, relay_state: undefined}, command))
  assert.throws(() => tplink.simulate(relay, {key: 'power', value: 1}))
  assert.throws(() => tplink.simulate(relay))
})

test('Hue keeps saved brightness and power independent, validates limits and rejects unsupported writes', () => {
  const [dimmable, fixed] = hue.examples
  const level = value => ({key: 'brightness', value})
  const power = {key: 'power', value: true}
  assert.deepEqual(hue.read(dimmable).readings.map(item => item.value), [false, 50])
  const changed = hue.simulate(dimmable, level(78))
  assert.deepEqual(hue.read(changed).readings.map(item => item.value), [false, 78])
  assert.deepEqual(hue.read(hue.simulate(changed, power)).readings.map(item => item.value), [true, 78])
  assert.equal(dimmable.state.bri, 127)
  for (const value of [0, 101, 2.5, '50']) assert.throws(() => hue.simulate(dimmable, level(value)))
  assert.throws(() => hue.simulate(fixed, level(50)))
  assert.throws(() => hue.simulate({...dimmable, online: false}, power))
  assert.throws(() => hue.simulate(dimmable))
  assert.equal(hue.read(fixed).readings[1].state, 'unsupported')
  const malformed = {...dimmable, state: {...dimmable.state, bri: 999, on: 1}}
  assert.ok(hue.read(malformed).readings.every(item => item.state === 'unknown'))
})
