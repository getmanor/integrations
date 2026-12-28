// Invented records for a Kasa-style plug. No vendor code or protocol implementation.
export const provider = 'kasa-example'
export const capability = 'switch'
export const examples = [
  {deviceId: 'plug-1', alias: 'Desk lamp', status: 'online', relay_state: 1},
  {deviceId: 'plug-2', alias: 'Reading lamp', status: 'offline', relay_state: 0},
  {deviceId: 'plug-3', alias: 'Wall lamp', status: 'online'},
]
export function read(row) {
  const available = row.status === 'online'
  const power = row.relay_state === 1 ? 'on' : row.relay_state === 0 ? 'off' : 'unknown'
  return {id: row.deviceId, name: row.alias, state: available ? power : 'offline'}
}
export function simulate(row, value) {
  return {...row, relay_state: value ? 1 : 0}
}
