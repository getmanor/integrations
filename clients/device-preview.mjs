const states = new Set(['available', 'unknown', 'offline', 'stale', 'unsupported'])
const kinds = new Set(['number', 'boolean', 'text'])

function requireValid(condition) {
  if (!condition) throw new Error('Invalid v2 snapshot')
}

function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function token(value, pattern) {
  requireValid(typeof value === 'string' && pattern.test(value))
  return value
}

function label(value, limit = 60) {
  requireValid(typeof value === 'string' && value.trim() && value.length <= limit &&
    !/[|\p{Cc}\p{Cf}\u2028\u2029]/u.test(value))
  return value
}

// Round to 12 significant digits so every preview uses the same decimal display.
function decimal(value) {
  if (value === 0) return '0'
  let magnitude = Math.abs(value)
  let exponent = 0
  while (magnitude >= 10) {
    magnitude /= 10
    exponent++
  }
  while (magnitude < 1) {
    magnitude *= 10
    exponent--
  }
  let rounded = Math.floor(magnitude * 1e11 + 0.5)
  if (rounded === 1e12) {
    rounded /= 10
    exponent++
  }
  const digits = String(rounded).replace(/0+$/, '')
  const point = exponent + 1
  const sign = value < 0 ? '-' : ''
  if (exponent < -6 || exponent >= 12) {
    const fraction = digits.length > 1 ? '.' + digits.slice(1) : ''
    return sign + digits[0] + fraction + 'e' + exponent
  }
  if (point <= 0) return sign + '0.' + '0'.repeat(-point) + digits
  if (point >= digits.length) return sign + digits.padEnd(point, '0')
  return sign + digits.slice(0, point) + '.' + digits.slice(point)
}

function readingValue({kind, value}, unit) {
  if (kind === 'text') return label(value)
  if (kind === 'boolean') {
    requireValid(typeof value === 'boolean')
    return String(value)
  }
  requireValid(Number.isFinite(value))
  return decimal(value) + (unit ? ' ' + unit : '')
}

export function presentV2(snapshot) {
  requireValid(object(snapshot) && snapshot.schemaVersion === 2 && Array.isArray(snapshot.devices))
  const rows = []
  const paths = new Set()
  for (const device of snapshot.devices) {
    requireValid(object(device) && Array.isArray(device.readings) &&
      device.readings.length >= 1 && device.readings.length <= 32)
    const provider = token(device.provider, /^[a-z][a-z0-9-]{0,39}(?![\s\S])/)
    const id = token(device.id, /^[A-Za-z0-9_-]{1,48}(?![\s\S])/)
    const path = provider + '/' + id
    requireValid(!paths.has(path))
    paths.add(path)
    const name = label(device.name)
    const keys = new Set()
    for (const reading of device.readings) {
      requireValid(object(reading))
      const key = token(reading.key, /^[A-Za-z0-9_-]{1,48}(?![\s\S])/)
      requireValid(!keys.has(key) && states.has(reading.state) && kinds.has(reading.kind))
      keys.add(key)
      let unit = ''
      if (Object.hasOwn(reading, 'unit')) {
        requireValid(reading.kind === 'number')
        unit = label(reading.unit, 12)
      }
      const fields = [path, name, key, reading.state]
      const available = reading.state === 'available'
      requireValid(available === Object.hasOwn(reading, 'value'))
      if (available) fields.push(readingValue(reading, unit))
      rows.push(fields.join(' | '))
    }
  }
  return rows
}
