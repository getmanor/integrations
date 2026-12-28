export const provider = 'matter';

export const examples = [
  { id: 'fern1', name: 'Fern shelf', temperatureC: 21.8, humidityPercent: 56, illuminanceLux: 330 },
  { id: 'loft2', name: 'Loft', occupied: false },
];

export function read(row) {
  const readings = [];
  function add(key, kind, valid, unit) {
    if (!Object.hasOwn(row, key)) return;
    const reading = { key, kind, state: 'unknown' };
    if (unit) reading.unit = unit;
    if (row.online === false) reading.state = 'offline';
    else if (row.stale === true) reading.state = 'stale';
    else if (valid) {
      reading.state = 'available';
      reading.value = row[key];
    }
    readings.push(reading);
  }

  add('temperatureC', 'number', Number.isFinite(row.temperatureC) && row.temperatureC >= -273.15, '°C');
  add('humidityPercent', 'number', Number.isFinite(row.humidityPercent) && row.humidityPercent >= 0 && row.humidityPercent <= 100, '%');
  add('illuminanceLux', 'number', Number.isFinite(row.illuminanceLux) && row.illuminanceLux >= 0, 'lx');
  add('occupied', 'boolean', typeof row.occupied === 'boolean');
  if (!readings.length) {
    const state = row.online === false ? 'offline' : row.stale === true ? 'stale' : 'unsupported';
    readings.push({ key: 'sensor', kind: 'text', state });
  }
  return { id: row.id, name: row.name, readings };
}
