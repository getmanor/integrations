// v2 is opt-in. The original lab.mjs and its v1 fixtures stay independent.
import * as airthings from './adapters/airthings.mjs'
import * as tplink from './adapters/tplink.mjs'
import * as hue from './adapters/hue.mjs'
import * as dyson from './adapters/dyson.mjs'
import * as lg from './adapters/lg.mjs'
import * as geappliances from './adapters/geappliances.mjs'
import * as bhyve from './adapters/bhyve.mjs'
import * as matter from './adapters/matter.mjs'
import * as thermostat from './adapters/thermostat.mjs'
import * as watermeter from './adapters/watermeter.mjs'

const adapters = [airthings, tplink, hue, dyson, lg, geappliances, bhyve, matter, thermostat, watermeter]
const registry = new Map(adapters.map(a => [a.provider, a]))
if (adapters.some(a => typeof a.provider !== 'string' || !/^[a-z][a-z0-9-]{0,39}$/.test(a.provider))) {
  throw Error('Invalid provider ID')
}
if (registry.size !== adapters.length) throw Error('Duplicate provider')
export const providers = Object.freeze([...registry.keys()])
export const examples = () => adapters.flatMap(a => a.examples.map(row => ({provider: a.provider, row: structuredClone(row)})))

const id = x => typeof x === 'string' && /^[A-Za-z0-9_-]{1,48}$/.test(x)
const label = (x, limit = 60) => typeof x === 'string' && x.trim().length > 0 &&
  x.length <= limit && !/[|\p{Cc}\p{Cf}\u2028\u2029]/u.test(x)
const states = new Set(['available', 'unknown', 'offline', 'stale', 'unsupported'])
const valid = {number: Number.isFinite, boolean: x => typeof x === 'boolean', text: x => label(x)}

function normalize(reading) {
  const {key, state, kind, unit, value} = reading
  if (!id(key) || !states.has(state) || !Object.hasOwn(valid, kind) ||
      (unit !== undefined && (kind !== 'number' || !label(unit, 12)))) throw Error('Invalid reading')
  if (state === 'available' ? !valid[kind](value) : Object.hasOwn(reading, 'value')) {
    throw Error('Inconsistent reading')
  }
  const result = {key, kind, state}
  if (unit !== undefined) result.unit = unit
  if (state === 'available') result.value = value
  return result
}

// One sample home per invocation. Identity and access are the host's responsibility.
export function mapDevice(provider, row) {
  const adapter = registry.get(provider)
  if (!adapter) throw Error('Unknown provider')
  if (!row || typeof row !== 'object' || Array.isArray(row) ||
      ['stale','online'].some(k => Object.hasOwn(row, k) && typeof row[k] !== 'boolean')) {
    throw Error('Invalid input')
  }
  const device = adapter.read(structuredClone(row))
  if (!id(device.id) || !label(device.name) || !Array.isArray(device.readings) ||
      device.readings.length < 1 || device.readings.length > 32) throw Error('Invalid device')
  const readings = device.readings.map(normalize)
  if (new Set(readings.map(r => r.key)).size !== readings.length) throw Error('Duplicate key')
  if ((row.online === false || row.stale === true) && readings.some(r => r.state === 'available')) {
    throw Error('Inconsistent device health')
  }
  return {provider, id: device.id, name: device.name, readings}
}

export function snapshotV2(entries = examples()) {
  const seen = new Set()
  if (!Array.isArray(entries)) throw Error('Expected an array of devices')
  const devices = Array.from(entries, entry => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw Error('Invalid device entry')
    const {provider, row} = entry
    const device = mapDevice(provider, row)
    const key = provider + '/' + device.id
    if (seen.has(key)) throw Error('Duplicate device')
    seen.add(key)
    return device
  })
  return {schemaVersion: 2, devices}
}

// Local copy only. No caller-supplied provider code, backend or live transport.
export function simulateV2(command, entries = examples()) {
  if (!command || Object.keys(command).sort().join() !== 'id,key,provider,value') throw Error('Invalid command')
  const {provider, id, key, value} = command
  const index = snapshotV2(entries).devices.findIndex(d => d.provider === provider && d.id === id)
  const adapter = registry.get(provider)
  if (index < 0 || ![tplink, hue].includes(adapter)) throw Error('No simulator for this device')
  const row = structuredClone(entries[index].row)
  const target = mapDevice(provider, row).readings.find(r => r.key === key)
  if (target?.state !== 'available' || !valid[target.kind](value)) throw Error('Unavailable control')
  const result = mapDevice(provider, adapter.simulate(row, {key, value}))
  if (result.id !== id || !result.readings.some(r => r.key === key && r.state === 'available' && r.value === value)) {
    throw Error('Simulation did not confirm requested value')
  }
  return result
}
