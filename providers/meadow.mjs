// A fictional second manufacturer uses a different state representation.
export const provider = 'meadow'
export const capability = 'switch'
export const examples = [
  {serial: 'plug-1', label: 'Porch lamp', connected: true, lit: false},
]
export function read(row) {
  const power = row.lit === true ? 'on' : row.lit === false ? 'off' : 'unknown'
  return {id: row.serial, name: row.label, state: row.connected === true ? power : 'offline'}
}
export function simulate(row, value) {
  return {...row, lit: value}
}
