import {test} from 'node:test'
import assert from 'node:assert/strict'
import {providers, examples, mapDevice, snapshotV2, simulateV2, applySimulation} from '../devices.mjs'
import {snapshot} from '../lab.mjs'

test('v2 covers plugs, lights and cameras without changing v1 or mutating input', () => {
  const old = snapshot(), sample = examples(), before = structuredClone(sample)
  const result = snapshotV2(sample)
  assert.equal(result.schemaVersion, 2)
  assert.deepEqual(sample, before)
  assert.equal(result.devices.length, sample.length)
  assert.ok(providers.includes('tplink'))
  assert.ok(providers.includes('camera'))
  assert.deepEqual([...new Set(result.devices.map(d => d.provider))], providers)
  assert.deepEqual(snapshot(), old)
  assert.equal(old.schemaVersion, 1)
})

test('no adapter presents stale or disconnected data as current', () => {
  for (const {provider,row} of examples()) {
    for (const health of [{online:false}, {stale:true}]) {
      const d = mapDevice(provider,{...row,...health,unrelatedField:'should-not-escape'})
      assert.ok(d.readings.every(r => r.state !== 'available' && !('value' in r)), provider)
      assert.ok(!JSON.stringify(d).includes('should-not-escape'))
    }
  }
})

test('unknown providers, duplicate devices, corrupt health and ambiguous IDs are rejected', () => {
  const example = examples().find(entry => entry.provider === 'tplink')
  assert.throws(() => snapshotV2([example,example]), /Duplicate/)
  assert.throws(() => snapshotV2(new Array(1)), /Invalid device entry/)
  assert.throws(() => snapshotV2([null]), /Invalid device entry/)
  assert.throws(() => snapshotV2({}), /array/)
  assert.throws(() => mapDevice('typo',example.row), /Unknown/)
  assert.throws(() => mapDevice(example.provider,{...example.row, deviceId:'bad/name'}), /Invalid/)
  assert.throws(() => mapDevice(example.provider,{...example.row, online:'false'}), /Invalid/)
})

test('a command selects a provider and device, even when a camera has the same ID', () => {
  const entries = [
    {provider:'tplink',row:{deviceId:'one',alias:'Fan',status:'online',relay_state:0}},
    {provider:'camera',row:{id:'one',name:'Garden',online:true,streamAvailable:true}},
  ]
  const before = structuredClone(entries)
  const request = {provider:'tplink',id:'one',key:'power',value:true}
  assert.equal(simulateV2(request,entries).readings[0].value,true)
  for (const change of [{provider:'other'}, {provider:'camera'}, {value:1}, {key:'brightness'}, {id:'missing'}, {extra:1}]) {
    assert.throws(() => simulateV2({...request,...change},entries))
  }
  assert.deepEqual(entries,before)
})

test('the browser can keep a dimming change across a power cycle without changing the starter snapshot', () => {
  const original = examples()
  const initial = snapshotV2(original)
  const isLamp = device => device.provider === 'tplink' && device.id === 'light-a'
  let entries = original
  for (const [key,value] of [['power',false],['brightness',36],['power',true]]) {
    const step = applySimulation({provider:'tplink',id:'light-a',key,value},entries)
    entries = step.entries
    assert.deepEqual(step.device,snapshotV2(entries).devices.find(isLamp))
  }
  const current = snapshotV2(entries)
  const lamp = current.devices.find(isLamp)
  assert.deepEqual(lamp.readings.map(r => r.value),[true,36])
  assert.deepEqual(current.devices.filter(d => d !== lamp),initial.devices.filter(d => !isLamp(d)))
  assert.deepEqual(snapshotV2(original),initial)
  assert.deepEqual(snapshotV2(),initial)
})

test('cameras are read-only and the snapshot excludes transport and unrelated fields', () => {
  const entry = examples().find(e => e.provider === 'camera')
  const row = {...entry.row, address:'private', frame:'private', source:'private'}
  const device = mapDevice('camera',row)
  assert.ok(!JSON.stringify(device).includes('private'))
  for (const {key,value} of device.readings) {
    assert.throws(() => simulateV2({provider:'camera',id:device.id,key,value}), /No simulator/)
  }
  assert.throws(() => simulateV2({provider:'tplink',id:'plug-b',key:'power',value:true}),/Unavailable/)
})
