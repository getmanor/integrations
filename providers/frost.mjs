// An imaginary sensor reports a reading in tenths of a degree Celsius.
export const provider = 'frost'
export const capability = 'temperature'
export const examples = [
  {key: 'hall', room: 'Hall', connected: true, reading: 215},
  {key: 'outside', room: 'Outside', connected: true, reading: -3},
  {key: 'loft', room: 'Loft', connected: false, reading: 199},
  {key: 'study', room: 'Study', connected: true},
]

export function read(row) {
  const device = {id: row.key, name: row.room}
  if (row.connected !== true) return {...device, state: 'offline'}
  if (row.reading == null) return {...device, state: 'unknown'}
  return {...device, state: 'available', celsiusTenths: row.reading}
}
