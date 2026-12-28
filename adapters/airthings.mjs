export const provider = 'airthings'
export const examples = [
  {id: 'air-a', name: 'Studio', data: {temp: 21.7, humidity: 43, co2: 520, pm2_5: 0}},
  {id: 'air-b', name: 'Loft', stale: true, data: {radon: 12}},
]

const units = {
  temp: '°C', humidity: '%', co2: 'ppm', voc: 'ppb', pressure: 'hPa',
  radon: 'Bq/m³', pm1: 'µg/m³', pm25: 'µg/m³', battery: '%',
}

function isValidSample(key, value) {
  if (!Number.isFinite(value)) return false
  if (key === 'temp') return value >= -273.15
  if (key === 'humidity' || key === 'battery') return value >= 0 && value <= 100
  return value >= 0
}

export function read(row) {
  const data = row.data ?? {}
  const readings = []
  for (const [key, unit] of Object.entries(units)) {
    const field = key === 'pm25' && !Object.hasOwn(data, key) ? 'pm2_5' : key
    if (!Object.hasOwn(data, field)) continue
    const value = data[field]
    let state = 'available'
    if (row.online === false) state = 'offline'
    else if (row.stale === true) state = 'stale'
    else if (!isValidSample(key, value)) state = 'unknown'
    const reading = {key, kind: 'number', state, unit}
    if (state === 'available') reading.value = value
    readings.push(reading)
  }
  if (!readings.length) {
    const state = row.online === false ? 'offline' : row.stale === true ? 'stale' : 'unknown'
    readings.push({key: 'sample', kind: 'text', state})
  }
  return {id: row.id, name: row.name, readings}
}
