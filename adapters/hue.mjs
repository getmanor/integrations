export const provider = 'hue'
export const examples = [
  {id: 'lamp-a', name: 'Desk', state: {reachable: true, on: false, bri: 127}},
  {id: 'lamp-b', name: 'Hall', state: {reachable: true, on: true}},
]

export function read(row) {
  const {reachable, on, bri} = row.state ?? {}
  const power = {key: 'power', kind: 'boolean', state: 'unknown'}
  const level = {key: 'brightness', kind: 'number', unit: '%', state: 'unknown'}
  if (row.online === false || reachable === false) {
    power.state = level.state = 'offline'
  } else if (row.stale === true) {
    power.state = level.state = 'stale'
  } else if (reachable === true || (reachable == null && row.online === true)) {
    if (typeof on === 'boolean') {
      power.state = 'available'
      power.value = on
    }
    if (!Object.hasOwn(row.state ?? {}, 'bri')) level.state = 'unsupported'
    else if (Number.isInteger(bri) && bri >= 1 && bri <= 254) {
      level.state = 'available'
      level.value = Math.max(1, Math.round(bri * 100 / 254))
    }
  }
  return {id: row.id, name: row.name, readings: [power, level]}
}

export function simulate(row, command) {
  const target = read(row).readings.find(item => item.key === command?.key)
  if (target?.state !== 'available') throw new Error('Unavailable light command')
  const {key, value} = command
  if (key === 'power' && typeof value === 'boolean') {
    return {...row, state: {...row.state, on: value}}
  }
  if (key === 'brightness' && Number.isInteger(value) && value >= 1 && value <= 100) {
    return {...row, state: {...row.state, bri: Math.round(value * 254 / 100)}}
  }
  throw new TypeError('Expected boolean power or integer brightness from 1 to 100')
}
