// Host only. The caller owns authorization, transport, deadlines and direct reads.
import {publicAlias} from './identity.mjs'
import {isIP} from 'node:net'
import {snapshotV2} from '../devices.mjs'

const limit = 64
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)

function checkBindings(bindings) {
  if (!Array.isArray(bindings) || bindings.length > limit) throw Error('Invalid bridge bindings')
  const seen = new Set()
  const selected = Array.from(bindings, binding => {
    if (!record(binding)) throw Error('Invalid bridge binding')
    const {id, name, deviceId} = binding
    if (!publicAlias(id, name) || typeof deviceId !== 'string' || !/^[a-zA-Z0-9:_-]{3,128}$/.test(deviceId) ||
        isIP(deviceId) || seen.has(deviceId)) throw Error('Invalid or duplicate bridge identity')
    seen.add(deviceId)
    return {id, name, deviceId, allowPower: Object.hasOwn(binding, 'allowPower') && binding.allowPower === true}
  })
  if (selected.some(({id, name}) => seen.has(id) || seen.has(name.trim()))) {
    throw Error('Use public aliases distinct from device identifiers')
  }
  // Validate public identifiers, uniqueness and names before any host call.
  snapshotV2(selected.map(binding => entry(binding)))
  return selected
}

function entry({id, name}, sample) {
  const row = {deviceId: id, alias: name}
  // Inventory age is advisory. A failed relay read can carry a placeholder zero.
  if (sample?.online === false || sample?.status === 'offline') row.status = 'offline'
  else if (sample?.stale === true) row.stale = true
  else if (sample?.status === 'online' && (!Object.hasOwn(sample, 'online') || sample.online === true) &&
      (!Object.hasOwn(sample, 'stale') || sample.stale === false) &&
      Number.isFinite(sample.sampleAgeSec) && sample.sampleAgeSec >= 0) {
    if (sample.sampleAgeSec > 45) row.stale = true
    else {
      row.status = 'online'
      row.relay_state = sample.relay_state
    }
  }
  return {provider: 'tplink', row}
}

async function inventory(selected, listLights) {
  try {
    const result = await listLights()
    if (result?.success !== true || !Array.isArray(result.devices) || result.devices.length > limit) {
      throw Error()
    }
    const samples = new Map()
    for (const sample of result.devices) {
      if (!record(sample) || typeof sample.deviceId !== 'string' || samples.has(sample.deviceId)) throw Error()
      samples.set(sample.deviceId, sample)
    }
    const snapshot = snapshotV2(selected.map(binding => entry(binding, samples.get(binding.deviceId))))
    return {snapshot, exact: result.exactDeviceControl === true}
  } catch {
    throw Error('Bridge inventory unavailable or ambiguous')
  }
}

export async function readBridge(bindings, {listLights}) {
  return (await inventory(checkBindings(bindings), listLights)).snapshot
}

export async function setBridgePower(bindings, command, {listLights, trigger, confirm}) {
  if (!record(command) || Reflect.ownKeys(command).length !== 4 ||
      !['provider','id','key','value'].every(key => Object.hasOwn(command, key))) {
    throw Error('Invalid bridge power command')
  }
  const {provider, id, key, value} = command
  if (provider !== 'tplink' || key !== 'power' || typeof value !== 'boolean') {
    throw Error('Invalid bridge power command')
  }
  const selected = checkBindings(bindings)
  const target = selected.find(binding => binding.id === id)
  if (!target?.allowPower || typeof trigger !== 'function' || typeof confirm !== 'function') {
    throw Error('Bridge control unavailable')
  }
  const {snapshot, exact} = await inventory(selected, listLights)
  const current = snapshot.devices.find(device => device.id === target.id)
  if (!exact || current.readings[0].state !== 'available') throw Error('Bridge control unavailable')

  const {deviceId} = target
  const state = Number(value)
  try {
    const ack = await trigger({deviceId, state, exactDevice: true})
    if (ack?.success !== true || ack.exactDevice !== true || ack.state !== state ||
        (Object.hasOwn(ack, 'source') && ack.source !== 'lan') ||
        (Object.hasOwn(ack, 'deviceId') && ack.deviceId !== deviceId)) throw Error()
    // The list cache may echo the requested state immediately after a write.
    // confirm must take a new direct reading, even if the original state matched.
    const startedAt = Date.now()
    const sample = await confirm(deviceId)
    const receivedAt = Date.now()
    if (!record(sample) || sample.deviceId !== deviceId ||
        !Number.isSafeInteger(sample.observedAt) || sample.observedAt < startedAt ||
        sample.observedAt > receivedAt || receivedAt - sample.observedAt > 45_000 ||
        sample.sampleAgeSec * 1000 > receivedAt - startedAt) throw Error()
    const [device] = snapshotV2([entry(target, sample)]).devices
    if (device.readings[0].value !== value) throw Error()
    return device
  } catch {
    // The device may already have acted. Never retry on an ambiguous outcome.
    throw Error('Bridge power change unconfirmed')
  }
}
