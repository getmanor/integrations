import test from 'node:test'
import assert from 'node:assert/strict'
import {snapshot, simulate} from '../lab.mjs'
import * as kasa from '../providers/kasa-example.mjs'
import {adapters} from '../catalog.mjs'

const request = {provider:'meadow',id:'plug-1',action:'setPower',value:true}
test('two brands can have the same ID and keep different states', () => {
  const devices = snapshot().devices.filter(d => d.id === 'plug-1')
  assert.equal(devices.find(d=>d.provider==='meadow').state, 'off')
  assert.equal(devices.find(d=>d.provider==='kasa-example').state, 'on')
})
test('fake action returns confirmed state without changing the original fixture', () => {
  const before = snapshot()
  assert.deepEqual(simulate(request), {provider:'meadow',id:'plug-1',capability:'switch',name:'Porch lamp',state:'on'})
  assert.equal(simulate({...request,provider:'kasa-example',value:false}).state, 'off')
  assert.deepEqual(snapshot(), before)
})
test('a missing reading is different from off and from offline', () => {
  assert.deepEqual(snapshot([kasa]).devices.map(d=>d.state), ['on','offline','unknown'])
  for(const id of ['plug-2','plug-3']) assert.throws(()=>simulate({...request,provider:'kasa-example',id}), /Unavailable/)
})
test('unknown routes never fall back to another brand', () => {
  for (const patch of [{provider:'missing'},{id:'missing'}]) assert.throws(()=>simulate({...request,...patch}),/Unavailable/)
})
test('only typed switch requests are supported', () => {
  for (const patch of [{action:'unlock'},{value:1},{value:'true'},{extra:'x'}])
    assert.throws(()=>simulate({...request,...patch}),/Unsupported/)
})
test('reject duplicate registrations or IDs within a provider', () => {
  assert.throws(()=>snapshot([kasa,kasa]), /duplicate/)
  assert.throws(()=>snapshot([{...kasa,examples:[...kasa.examples,...kasa.examples]}]), /Duplicate/)
})
test('reject invalid state and drop unrecognized raw fields', () => {
  const a = {...kasa,read: row=>({...kasa.read(row),privateData:'fixture-only'})}
  assert.ok(!JSON.stringify(snapshot([a])).includes('fixture-only'))
  assert.throws(()=>snapshot([{...a,read:r=>({...a.read(r),state:'invalid'})}]),/Invalid/)
})
for(const a of adapters.filter(a => a.capability === 'switch')) test(a.provider+' has a switch that can be simulated', () => {
  const d = snapshot([a]).devices.find(d=>['on','off'].includes(d.state))
  assert.ok(d)
  assert.equal(simulate({provider:d.provider,id:d.id,action:'setPower',value:d.state==='off'}).state,d.state==='off'?'on':'off')
})
