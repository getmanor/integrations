export const provider = 'tplink'
export const examples = [
  {deviceId: 'plug-a', alias: 'Fan', status: 'online', relay_state: 0},
  {deviceId: 'plug-b', alias: 'Lamp', status: 'offline', light_state: {on_off: 1}},
]

export function read(row) {
  const raw = row.relay_state ?? row.light_state?.on_off
  const power = {key: 'power', kind: 'boolean', state: 'unknown'}
  if (row.online === false || row.status === 'offline') power.state = 'offline'
  else if (row.stale === true) power.state = 'stale'
  else if ((row.status === 'online' || (row.status == null && row.online === true))
      && (raw === 0 || raw === 1)) {
    power.state = 'available'
    power.value = raw === 1
  }
  return {id: row.deviceId, name: row.alias, readings: [power]}
}

export function simulate(row, command) {
  if (command?.key !== 'power' || typeof command.value !== 'boolean'
      || read(row).readings[0].state !== 'available') {
    throw new Error('Invalid or unavailable switch command')
  }
  const bit = Number(command.value)
  if (row.relay_state != null) return {...row, relay_state: bit}
  return {...row, light_state: {...row.light_state, on_off: bit}}
}
