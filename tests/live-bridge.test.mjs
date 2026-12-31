import assert from 'node:assert/strict'
import test from 'node:test'
import {readBridge, setBridgePower} from '../live/bridge.mjs'

const lamp = Object.freeze({id:'lamp-a', name:'Desk', deviceId:'invented-a', allowPower:true})
const fan = Object.freeze({id:'plug-b', name:'Fan', deviceId:'invented-b'})
const bindings = [lamp, fan]
const command = {provider:'tplink', id:lamp.id, key:'power', value:true}
const sample = {deviceId:lamp.deviceId, status:'online', sampleAgeSec:0, relay_state:0, alias:'private label'}
const inventory = {success:true, exactDeviceControl:true, devices:[sample]}
const ack = {success:true, exactDevice:true, state:1, source:'lan'}
const on = {...sample, relay_state:1}
const power = value => ({key:'power', kind:'boolean', state:'available', value})
const device = ({id, name}, reading) => ({provider:'tplink', id, name, readings:[reading]})

test('bridge projects only bound public identities in binding order and uses per-device age', async () => {
  const devices = [
    {...on, deviceId:fan.deviceId}, {...sample, deviceId:'invented-c'}, {...sample, sampleAgeSec:45},
  ]
  const listLights = () => ({success:true, devices, stale:true})
  assert.deepEqual(await readBridge(bindings, {listLights}), {
    schemaVersion:2, devices:[device(lamp, power(false)), device(fan, power(true))],
  })
})

test('missing, stale and unread samples omit power and cannot enable a write', async () => {
  let writes = 0
  for (const [changes, state] of [
    [null,'unknown'], [{status:'unreachable'},'unknown'], [{status:undefined},'unknown'],
    [{online:false, stale:true},'offline'], [{status:'offline'},'offline'],
    [{online:1},'unknown'], [{stale:'false'},'unknown'], [{stale:true},'stale'], [{sampleAgeSec:45.01},'stale'],
    ...[undefined,null,'0',NaN,Infinity,-1].map(sampleAgeSec => [{sampleAgeSec},'unknown']),
    ...[undefined,null,'0',false,2].map(relay_state => [{relay_state},'unknown']),
  ]) {
    const listLights = () => ({...inventory, devices:changes ? [{...sample, ...changes}] : []})
    const result = await readBridge([lamp], {listLights})
    assert.deepEqual(result.devices, [device(lamp, {key:'power', kind:'boolean', state})])
    await assert.rejects(setBridgePower([lamp], command, {
      listLights, trigger:() => { writes++ }, confirm:() => on,
    }), /unavailable/)
  }
  assert.equal(writes, 0)
})

test('bad bindings and ambiguous or unsuccessful inventories fail closed', async () => {
  let calls = 0
  for (const invalid of [
    [lamp,{...fan, id:lamp.id}], [lamp,{...fan, deviceId:lamp.deviceId}],
    [{...lamp, id:lamp.deviceId}], [{...lamp, name:lamp.deviceId}], [{...lamp, deviceId:'::1'}], [{...lamp, deviceId:'a b'}], [{...lamp, name:'|'}],
  ]) {
    await assert.rejects(readBridge(invalid, {listLights:() => { calls++ }}))
  }
  assert.equal(calls, 0)
  for (const listLights of [
    () => ({...inventory, success:false}), () => ({...inventory, devices:[sample,sample]}),
    () => ({...inventory, devices:Array(65).fill(sample)}), () => { throw Error('private failure') },
  ]) {
    await assert.rejects(readBridge(bindings, {listLights}), {message:'Bridge inventory unavailable or ambiguous'})
    await assert.rejects(setBridgePower(bindings, command, {
      listLights, trigger:() => { calls++ }, confirm:() => on,
    }))
  }
  assert.equal(calls, 0)
})

test('only explicitly enabled exact boolean power commands with a confirmation callback can write', async () => {
  let writes = 0
  const host = {listLights:() => inventory, trigger:() => { writes++ }, confirm:() => on}
  for (const change of [
    {provider:'camera'}, {key:'brightness'}, {value:1}, {id:'other'}, {id:fan.id}, {extra:true},
  ]) {
    await assert.rejects(setBridgePower(bindings, {...command,...change}, host))
  }
  for (const allowPower of [false, undefined, 1, 'true']) {
    await assert.rejects(setBridgePower([{...lamp, allowPower}], command, host))
  }
  await assert.rejects(setBridgePower(bindings, command, {...host, confirm:undefined}))
  await assert.rejects(setBridgePower(bindings, command, {
    ...host, listLights:() => ({...inventory, exactDeviceControl:1}),
  }))
  assert.equal(writes, 0)
})

test('each direction gets one exact write followed by a separate fresh confirmation', async () => {
  for (const value of [true,false]) {
    const calls = []
    const state = Number(value)
    const result = await setBridgePower(bindings, {...command,value}, {
      listLights:async () => { calls.push('list'); return {...inventory, devices:[value ? sample : on]} },
      trigger:async request => { calls.push(request); return {...ack,state} },
      confirm:async id => { calls.push(id); return {...(value ? on : sample), observedAt:Date.now()} },
    })
    assert.deepEqual(calls, ['list',{deviceId:lamp.deviceId,state,exactDevice:true},lamp.deviceId])
    assert.deepEqual(result,device(lamp,power(value)))
  }
})

test('a matching value must come from a fresh read after acknowledgement, even for a no-op', async t => {
  let now = 100_000
  t.mock.method(Date, 'now', () => now)
  for (const getReading of [
    () => on,
    () => ({...on, observedAt:now - 1}),
    () => ({...on, observedAt:now + 1}),
    () => ({...on, observedAt:now, sampleAgeSec:45}),
    () => { const observedAt = now; now += 45_001; return {...on, observedAt} },
    () => { now--; return {...on, observedAt:now} },
  ]) {
    let writes = 0
    await assert.rejects(setBridgePower(bindings, command, {
      listLights:() => ({...inventory, devices:[on]}),
      trigger:() => { writes++; now++; return ack },
      confirm:getReading,
    }), {message:'Bridge power change unconfirmed'})
    assert.equal(writes, 1)
  }
})

test('ambiguous writes are never retried, never reported as confirmed and never expose host errors', async () => {
  const fail = () => { throw Error('private failure') }
  for (const [reply, reading] of [
    [fail], [{...ack,success:false}], [{...ack,exactDevice:false}], [{...ack,state:true}],
    [{...ack,source:'other'}], [{...ack,state:0}], [{...ack,deviceId:fan.deviceId}],
    [ack,fail], [ack,sample], [ack,{...on,status:'unreachable'}], [ack,{...on,sampleAgeSec:46}],
    [ack,{...on,deviceId:fan.deviceId}], [ack,{...on,stale:true}],
  ]) {
    let writes = 0, confirmations = 0
    await assert.rejects(setBridgePower(bindings,command,{
      listLights:() => inventory,
      trigger:() => { writes++; return reply === fail ? fail() : reply },
      confirm:() => { confirmations++; return reading === fail ? fail() : {...reading, observedAt:Date.now()} },
    }), {message:'Bridge power change unconfirmed'})
    assert.equal(writes,1)
    assert.equal(confirmations,reading ? 1 : 0)
  }
})
