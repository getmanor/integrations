// Web view model, also runnable from Node.
function label(value) {
  if (typeof value !== 'string' || !value.trim() || /[|\p{Cc}\u2028\u2029]/u.test(value)) {
    throw new Error('Invalid device label')
  }
  return value
}

function reading({ capability, state, celsiusTenths }) {
  const unavailable = state === 'unknown' || state === 'offline'
  if (capability === 'switch') {
    if (state === 'on' || state === 'off') return [state, 'enabled']
    if (unavailable) return [state, 'disabled']
  }
  if (capability === 'temperature') {
    if (unavailable) return [state, 'read-only']
    if (state === 'available' && Number.isInteger(celsiusTenths) &&
        celsiusTenths >= -1000 && celsiusTenths <= 2000) {
      return [`${(celsiusTenths / 10).toFixed(1)} °C`, 'read-only']
    }
  }
  throw new Error('Invalid capability, state or reading')
}

export function present({ schemaVersion, devices }) {
  if (schemaVersion !== 1 || !Array.isArray(devices)) throw new Error('Invalid snapshot')
  return Array.from(devices, device => {
    const path = label(device.provider) + '/' + label(device.id)
    return [path, label(device.name), ...reading(device)].join(' | ')
  })
}
