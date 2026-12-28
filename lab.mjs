// A single fictional home. These checks enforce a data contract, not code isolation.
import {adapters} from './catalog.mjs'

function deviceFrom(adapter, input) {
  const {provider, capability} = adapter
  const {id, name, state, celsiusTenths} = adapter.read(structuredClone(input))
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,48}$/.test(id) ||
      typeof name !== 'string' || !name.trim() || name.length > 60 ||
      /[|\p{Cc}\p{Cf}\u2028\u2029]/u.test(name)) throw Error('Invalid device identity')
  const device = {provider, id, name, capability, state}
  if (state === 'offline' || state === 'unknown') return device
  if (capability === 'switch' && (state === 'on' || state === 'off')) return device
  if (capability === 'temperature' && state === 'available' &&
      Number.isInteger(celsiusTenths) && celsiusTenths >= -1000 && celsiusTenths <= 2000) {
    return {...device, celsiusTenths}
  }
  throw Error('Invalid device state or reading')
}

function inventory(sources) {
  const providers = new Set()
  const records = []
  for (const adapter of sources) {
    const {provider, capability, read, examples, simulate} = adapter
    if (typeof provider !== 'string' || !/^[a-z][a-z0-9-]{0,38}$/.test(provider) || providers.has(provider))
      throw Error('Invalid or duplicate provider')
    if (typeof read !== 'function' || !Array.isArray(examples) || !examples.length ||
        !(capability === 'switch' && typeof simulate === 'function' ||
          capability === 'temperature' && simulate === undefined)) throw Error('Invalid adapter')
    providers.add(provider)
    const ids = new Set()
    for (const row of examples) {
      const device = deviceFrom(adapter, row)
      if (ids.has(device.id)) throw Error('Duplicate device')
      ids.add(device.id)
      records.push({adapter, row, device})
    }
  }
  return records
}

export function snapshot(sources = adapters) {
  return {schemaVersion: 1, devices: inventory(sources).map(record => record.device)}
}

export function simulate(command, sources = adapters) {
  if (!command || Object.keys(command).sort().join() !== 'action,id,provider,value' ||
      command.action !== 'setPower' || typeof command.value !== 'boolean') throw Error('Unsupported command')
  const match = inventory(sources).find(({device}) =>
    device.provider === command.provider && device.id === command.id)
  if (!match || match.device.capability !== 'switch' ||
      !['on', 'off'].includes(match.device.state)) throw Error('Unavailable')
  const {adapter, row, device} = match
  const changed = adapter.simulate(structuredClone(row), command.value)
  const result = deviceFrom(adapter, changed)
  if (result.id !== device.id || result.state !== (command.value ? 'on' : 'off')) {
    throw Error('Change unconfirmed')
  }
  return result
}
