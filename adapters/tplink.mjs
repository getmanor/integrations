export const provider = 'tplink'
export const examples = [
  {deviceId: 'plug-a', alias: 'Fan', status: 'online', relay_state: 0},
  {deviceId: 'plug-b', alias: 'Lamp', status: 'offline', light_state: {on_off: 1}},
  {deviceId: 'light-a', alias: 'Desk light', status: 'online', light_state: {on_off: 1, brightness: 60}},
]

const validLevel = value => Number.isInteger(value) && value >= 1 && value <= 100

function sampleState(row) {
  if (row.online === false || row.status === 'offline') return 'offline'
  if (row.stale === true) return 'stale'
  if (['online', 'stale'].some(key => Object.hasOwn(row, key) && typeof row[key] !== 'boolean')) {
    return 'unknown'
  }
  if (row.status === 'online' || (row.status == null && row.online === true)) return 'available'
  return 'unknown'
}

export function read(row) {
  const state = sampleState(row)
  const raw = row.relay_state ?? row.light_state?.on_off
  const power = {key: 'power', kind: 'boolean', state}
  if (state === 'available') {
    if (raw === 0 || raw === 1) power.value = raw === 1
    else power.state = 'unknown'
  }

  const readings = [power]
  if (row.relay_state == null && Object.hasOwn(row.light_state ?? {}, 'brightness')) {
    const level = {key: 'brightness', kind: 'number', unit: '%', state}
    if (state === 'available') {
      if (validLevel(row.light_state.brightness)) level.value = row.light_state.brightness
      else level.state = 'unknown'
    }
    readings.push(level)
  }
  return {id: row.deviceId, name: row.alias, readings}
}

export function simulate(row, command) {
  const {key, value} = command ?? {}
  const {readings} = read(row)
  const target = readings.find(item => item.key === key)
  if (target?.state !== 'available') throw new Error('Unavailable TP-Link command')
  if (key === 'power' ? typeof value !== 'boolean' : !validLevel(value)) {
    throw new TypeError('Expected boolean power or integer brightness from 1 to 100')
  }

  const result = {deviceId: row.deviceId, alias: row.alias}
  if (row.status === 'online') result.status = 'online'
  else result.online = true
  if (row.relay_state != null) return {...result, relay_state: Number(value)}

  const [power, level] = readings
  const light = {}
  if (power.state === 'available') light.on_off = Number(key === 'power' ? value : power.value)
  if (level) light.brightness = key === 'brightness' ? value : level.value
  return {...result, light_state: light}
}
