// Invoked only by the local host. No discovery, durable cache or background polling.
import {publicAlias} from './identity.mjs'
import {execFile} from 'node:child_process'
import {isIPv4} from 'node:net'
import {fileURLToPath} from 'node:url'
import {mapDevice} from '../devices.mjs'

const worker = fileURLToPath(new URL('./kasa.py', import.meta.url))
const identity = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
const level = value => Number.isInteger(value) && value >= 1 && value <= 100
const plain = value => value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype

function privateHost(value) {
  if (typeof value !== 'string' || !isIPv4(value)) return false
  const [a,b,,d] = value.split('.').map(Number)
  return d !== 0 && d !== 255 && (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168))
}

export function validateLights(bindings) {
  const invalid = new TypeError('Invalid TP-Link configuration')
  if (!Array.isArray(bindings) || bindings.length > 8) throw invalid
  const ids = new Set(), hosts = new Set(), identities = new Set()
  return Array.from(bindings, item => {
    if (!plain(item) || Object.keys(item).some(k => !['id','name','kind','host','expectedId','allowControl'].includes(k))
        || !['id','name','kind','host'].every(k => Object.hasOwn(item, k))) throw invalid
    const {id, name, kind, host, expectedId, allowControl = false} = item
    if (!publicAlias(id, name) || ids.has(id)
        || !privateHost(host) || hosts.has(host) || !['plug','bulb'].includes(kind)
        || typeof allowControl !== 'boolean' || (allowControl && !identity(expectedId))
        || (Object.hasOwn(item, 'expectedId') && (!identity(expectedId) || identities.has(expectedId)))) throw invalid
    hosts.add(host)
    ids.add(id)
    if (expectedId) identities.add(expectedId)
    return {id, name, kind, host, ...(expectedId && {expectedId}), allowControl}
  })
}

function runWorker(request, signal) {
  return new Promise(resolve => {
    // The interpreter is selected by the host's activated Python environment.
    // Keep addresses, fingerprints and commands out of command-line arguments.
    const child = execFile('python3', ['-I', '-B', worker], {
      env: {PATH: process.env.PATH, LANG: 'C'}, timeout: 15_000, killSignal: 'SIGKILL',
      signal, maxBuffer: 4096, encoding: 'utf8',
    }, (error, output) => {
      if (error) return resolve({state: error.code === 'ENOENT' ? 'dependency' : 'unavailable'})
      try { resolve(JSON.parse(output)) } catch { resolve({state: 'unavailable'}) }
    })
    child.stdin.on('error', () => resolve({state: 'unavailable'}))
    child.stdin.end(JSON.stringify(request))
  })
}

async function query(binding, command, {exchange = runWorker, signal}) {
  const {kind, host, expectedId} = binding
  let result
  try {
    if (signal?.aborted) return null
    result = await exchange({kind, host, ...(expectedId && {expectedId}), ...(command && {command})}, signal)
  } catch { return null }
  if (result?.state === 'dependency') throw Error('Activate the Python environment with python-kasa 0.10.2')
  if (signal?.aborted || result?.state !== 'available' || !identity(result.fingerprint)
      || (expectedId && expectedId !== result.fingerprint) || typeof result.power !== 'boolean') return null
  return result
}

// Bindings are host-only. Never put this return value in a client snapshot.
export async function pairLight(configs, id, options = {}) {
  const bindings = validateLights(configs)
  const device = bindings.find(row => row.id === id)
  if (!device || device.expectedId) throw Error('Choose a configured, unpaired TP-Link device')
  const result = await query(device, null, options)
  if (!result) throw Error('No supported TP-Link device confirmed at this address')
  if (bindings.some(row => row.expectedId === result.fingerprint)) throw Error('Device already paired')
  return bindings.map(row => row.id === id ? {...row, expectedId: result.fingerprint} : row)
}

function row(device, result) {
  const input = {deviceId: device.id, alias: device.name, status: result ? 'online' : 'unknown'}
  if (!result) return input
  if (device.kind === 'plug') input.relay_state = Number(result.power)
  else {
    input.light_state = {on_off: Number(result.power)}
    if (result.power && level(result.brightness)) input.light_state.brightness = result.brightness
  }
  return input
}

export async function readLights(configs, options = {}) {
  const list = validateLights(configs)
  const rows = []
  // Limit the number of simultaneous Python workers on small home servers.
  for (let start = 0; start < list.length; start += 2) {
    const pair = await Promise.all(list.slice(start, start + 2).map(async device => {
      const result = device.expectedId ? await query(device, null, options) : null
      return row(device, result)
    }))
    rows.push(...pair)
  }
  return rows
}

export async function controlLight(configs, command, options = {}) {
  if (!plain(command) || Object.keys(command).sort().join() !== 'id,key,provider,value'
      || command.provider !== 'tplink') throw Error('Invalid TP-Link command')
  const {id, key, value} = command
  const device = validateLights(configs).find(row => row.id === id)
  if (!device?.allowControl || !device.expectedId) throw Error('Device control is disabled')
  if (!(key === 'power' && typeof value === 'boolean') &&
      !(key === 'brightness' && device.kind === 'bulb' && level(value))) throw Error('Invalid TP-Link command')
  // The worker reads the physical identity and state before writing, then
  // reads the same device again. Never retry a possibly applied command.
  const result = await query(device, {key, value}, options)
  const confirmed = mapDevice('tplink', row(device, result))
  if (!confirmed.readings.some(r => r.key === key && r.state === 'available' && r.value === value)) {
    throw Error('Device change unconfirmed. Check the device before trying again.')
  }
  return confirmed
}
