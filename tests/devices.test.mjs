import {test} from 'node:test'
import assert from 'node:assert/strict'
import {providers, examples, mapDevice, snapshotV2, simulateV2} from '../devices.mjs'
import {snapshot} from '../lab.mjs'

test('v2 covers all groups without changing v1 or mutating input', () => {
  const old = snapshot(), sample = examples(), before = structuredClone(sample)
  const result = snapshotV2(sample)
  assert.equal(result.schemaVersion, 2)
  assert.deepEqual(sample, before)
  assert.equal(result.devices.length, sample.length)
  assert.equal(providers.length, 10)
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
  const [example] = examples()
  assert.throws(() => snapshotV2([example,example]), /Duplicate/)
  assert.throws(() => snapshotV2(new Array(1)), /Invalid device entry/)
  assert.throws(() => snapshotV2([null]), /Invalid device entry/)
  assert.throws(() => snapshotV2({}), /array/)
  assert.throws(() => mapDevice('typo',example.row), /Unknown/)
  assert.throws(() => mapDevice(example.provider,{...example.row, id:'bad/name'}), /Invalid/)
  assert.throws(() => mapDevice(example.provider,{...example.row, online:'false'}), /Invalid/)
})

test('a light simulation is scoped to one provider and cannot change a sensor', () => {
  const entries = [
    {provider:'tplink',row:{deviceId:'one',alias:'Fan',status:'online',relay_state:0}},
    {provider:'hue',row:{id:'one',name:'Bulb',state:{reachable:true,on:true,bri:127}}},
    {provider:'watermeter',row:{id:'one',name:'Water',confidence:1,totalLitres:0}},
  ]
  const before = structuredClone(entries)
  const request = {provider:'tplink',id:'one', key:'power',value:true}
  assert.equal(simulateV2(request,entries).readings[0].value,true)
  assert.equal(simulateV2({...request,provider:'hue',key:'brightness',value:63},entries).readings[1].value,63)
  for (const change of [{provider:'other'}, {provider:'watermeter'}, {value:1}, {key:'unrecognized'}, {id:'missing'}, {extra:1}]) {
    assert.throws(() => simulateV2({...request,...change},entries))
  }
  assert.deepEqual(entries,before)
})
