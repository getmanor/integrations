import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readHome, control, pair, validateHome} from '../live/host.mjs'
import {presentV2} from '../clients/device-preview.mjs'

const pin = 'f'.repeat(64)
const bulb = {id: 'one', name: 'Desk', kind: 'bulb', host: '10.11.0.7', expectedId: pin}
const camera = {id: 'one', name: 'Porch', path: 'private-stream'}
const config = {tplink: [bulb], cameras: [camera]}
const permit = {tplink: [{...bulb, allowControl: true}]}
const command = {provider: 'tplink', id: 'one', key: 'brightness', value: 62}
const sample = {state: 'available', fingerprint: pin, power: true, brightness: 62}
const fetchImpl = async () => Response.json({items: [{name: 'private-stream_sub', ready: true}]})
const exchange = async () => ({...sample, alias: 'private-name', host: bulb.host})
const reading = device => Object.fromEntries(device.readings.map(r => [r.key, r.value ?? r.state]))

test('one live snapshot for the clients, public IDs scoped by provider, zero and false retained', async () => {
  const observations = [{id: 'one', path: camera.path, observedAt: Date.now(), motionDetected: true,
    recording: false, personDetected: false, framesPerSecond: 0, note: 'private-message'}]
  const data = await readHome(config, {fetchImpl, exchange, observations})
  assert.equal(presentV2(data).length, 7)
  assert.deepEqual(data.devices.map(d => [d.provider, d.id]), [['tplink','one'], ['camera','one']])
  assert.deepEqual(reading(data.devices[0]), {power: true, brightness: 62})
  assert.deepEqual(reading(data.devices[1]), {streamAvailable: true, recording: false,
    personDetected: false, motionDetected: true, framesPerSecond: 0})
  assert.doesNotMatch(JSON.stringify(data), /private-|10\.11|ffff|fingerprint|host|path|sampleAge/)
})

test('no inference from missing or conflicting camera observations', async () => {
  const valid = {id: camera.id, path: camera.path, observedAt: Date.now(), recording: true, motionDetected: true}
  for (const observations of [[], [valid, valid], ...[{id: 'other'}, {path: 'other'}, {stale: true}, {online: false},
    {observedAt: 0}, {observedAt: Date.now() + 60_000}].map(change => [{...valid, ...change}])]) {
    const data = await readHome({cameras: [camera]}, {fetchImpl, observations})
    const r = reading(data.devices[0])
    assert.equal(r.streamAvailable, true)
    assert.equal(r.recording, 'unknown')
    assert.equal(r.motionDetected, 'unknown')
  }
})

test('configuration is checked before a single read and unpaired addresses are never polled', async () => {
  let count = 0
  const trap = async () => { count++ }
  const {expectedId, ...unpaired} = bulb
  const data = await readHome({tplink: [unpaired]}, {exchange: trap})
  assert.equal(reading(data.devices[0]).power, 'unknown')
  for (const change of [{host: 'localhost'}, {host: '192.0.2.10'}, {host: '127.0.0.1'}, {host: '169.254.0.1'},
    {host: '10.0.0.255'}, {host: '10.0.0.0'}, {host: '10.0.0.03'}, {id: '../id'}, {name: '10.1.2.3'},
    {kind: 'camera'}, {expectedId: 'malformed'}, {allowControl: 1}, {endpoint: 'private'}]) {
    await assert.rejects(readHome({...config, tplink: [{...bulb, ...change}]}, {fetchImpl: trap, exchange: trap}))
  }
  for (const invalid of [{}, {cameras: null}, {tplink: [bulb, bulb]}, {tplink: [{...unpaired, allowControl: true}]},
    {tplink: [bulb, {...bulb, id: 'two', host: '10.11.0.8'}]}, {tplink: [bulb], extra: true}]) {
    assert.throws(() => validateHome(invalid))
  }
  assert.equal(count, 0)
})

test('explicit binding records a local identity once, without enabling any control', async () => {
  const {expectedId, ...unpaired} = bulb
  const initial = {tplink: [unpaired]}
  const paired = await pair(initial, bulb.id, {exchange: async request => {
    assert.deepEqual(request, {host: bulb.host, kind: bulb.kind})
    return sample
  }})
  assert.equal(paired.tplink[0].expectedId, expectedId)
  assert.equal(paired.tplink[0].allowControl, false)
  assert.equal(initial.tplink[0].expectedId, undefined)
  await assert.rejects(pair(paired, bulb.id, {exchange}))
  await assert.rejects(pair({tplink: [bulb, {...unpaired, id: 'other', host: '10.0.0.4'}]}, 'other', {exchange}))
  await assert.rejects(control(paired, command, {exchange}), /disabled/)
})

test('a changed device, lost response or missing power cannot fabricate a reading or authorize a write', async () => {
  for (const result of [{...sample, fingerprint: 'b'.repeat(64)}, {...sample, power: 1}, null,
    {...sample, state: 'mismatch'}, {...sample, state: 'unconfirmed'}]) {
    const calls = []
    const fake = async request => { calls.push(request); return result }
    const data = await readHome(permit, {exchange: fake})
    assert.equal(reading(data.devices[0]).power, 'unknown')
    await assert.rejects(control(permit, command, {exchange: fake}), /unconfirmed/)
    assert.equal(calls.length, 2)
  }
  const failed = await readHome(config, {exchange: async () => { throw Error('private') }, fetchImpl})
  assert.equal(reading(failed.devices[0]).power, 'unknown')
  assert.equal(reading(failed.devices[1]).streamAvailable, true)
  await assert.rejects(readHome(permit, {exchange: async () => ({state: 'dependency'})}), /python-kasa/)
})

test('only an allowed explicit provider, key, type and exact readback can confirm a command', async () => {
  let count = 0
  for (const change of [{provider: 'camera'}, {provider: 'other'}, {id: 'other'}, {key: 'color'},
    {key: 'power', value: 1}, {value: 0}, {value: 101}, {value: 1.5}, {extra: true}]) {
    await assert.rejects(control(permit, {...command, ...change}, {exchange: async () => { count++ }}))
  }
  assert.equal(count, 0)
  const data = await control(permit, command, {exchange: async request => {
    assert.deepEqual(request, {host: bulb.host, kind: 'bulb', expectedId: pin, command: {key: 'brightness', value: 62}})
    return sample
  }})
  assert.equal(reading(data).brightness, 62)
  await assert.rejects(control(permit, {...command, value: 63}, {exchange}), /unconfirmed/)
  const power = await control({tplink: [{...bulb, kind: 'plug', allowControl: true}]},
    {...command, key: 'power', value: false}, {exchange: async () => ({...sample, power: false})})
  assert.deepEqual(reading(power), {power: false})
})
