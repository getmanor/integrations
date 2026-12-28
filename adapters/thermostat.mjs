export const provider = 'thermostat';

export const examples = [
  {
    id: 'studio1', name: 'Studio', mode: 'HEAT_COOL',
    ambientTemperatureCelsius: 19.5, ambientHumidityPercent: 42,
    heatSetpointCelsius: 21, coolSetpointCelsius: 25,
  },
  {
    id: 'hall2', name: 'Hall', mode: 'COOL',
    ambientTemperatureCelsius: null, coolSetpointCelsius: 24,
  },
];

const modes = new Map([
  ['OFF', 'off'],
  ['HEAT', 'heat'],
  ['COOL', 'cool'],
  ['HEAT_COOL', 'auto'],
  ['AUTO', 'auto'],
  ['FAN', 'fan'],
  ['DRY', 'dry'],
]);

export function read(row) {
  const { ambientTemperatureCelsius, ambientHumidityPercent, heatSetpointCelsius, coolSetpointCelsius } = row;
  function sample(key, value, unit) {
    const reading = unit ? { key, kind: 'number', unit } : { key, kind: 'text' };
    if (row.online === false) return { ...reading, state: 'offline' };
    if (row.stale === true) return { ...reading, state: 'stale' };
    if (value === undefined) return { ...reading, state: 'unknown' };
    return { ...reading, state: 'available', value };
  }

  const celsius = value => Number.isFinite(value) && value >= -273.15 ? value : undefined;
  const humidity = Number.isFinite(ambientHumidityPercent) && ambientHumidityPercent >= 0 && ambientHumidityPercent <= 100
    ? ambientHumidityPercent
    : undefined;
  const mode = typeof row.mode === 'string' ? modes.get(row.mode.toUpperCase()) : undefined;
  const readings = [
    sample('temperatureC', celsius(ambientTemperatureCelsius), '°C'),
    sample('humidityPercent', humidity, '%'),
    sample('heatSetpointC', celsius(heatSetpointCelsius), '°C'),
    sample('coolSetpointC', celsius(coolSetpointCelsius), '°C'),
    sample('mode', mode),
  ];
  return { id: row.id, name: row.name, readings };
}
