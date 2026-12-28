export const provider = 'dyson';

export const examples = [
  {
    serial: 'dyson-demo-purifier', name: 'Studio purifier', connected: true,
    supportsHeat: false,
    state: { power: true, speed: 'AUTO', oscillation: false, filterLife: 74 },
    environmental: { temperature: 21.8, humidity: 47, pm25: 5, pm10: 9, voc: 1 },
  },
  {
    serial: 'dyson-demo-heater', name: 'Hall purifier heater', connected: true,
    productType: '527E',
    state: { power: true, speed: 4, heatMode: true, heatTarget: 23, hepaFilterLife: 56 },
    environmental: { temperature: 20.4, humidity: 43 },
  },
];

export function read(row) {
  const id = row.id ?? row.serial;
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,48}$/.test(id)) {
    throw new TypeError('Dyson row requires a stable adapter ID');
  }
  const name = typeof row.name === 'string' && row.name.length <= 60 && row.name.trim() && !/[\p{Cc}\p{Cf}|]/u.test(row.name)
    ? row.name : 'Dyson purifier';
  const blocked = row.online === false || row.connected === false ? 'offline'
    : row.stale === true ? 'stale' : undefined;
  const state = row.state ?? {};
  const env = row.environmental ?? {};
  const readings = [];

  function add(key, kind, value, unit, supported = true) {
    const valid = kind === 'number' ? Number.isFinite(value) : typeof value === 'boolean';
    const status = blocked ?? (!supported ? 'unsupported' : valid ? 'available' : 'unknown');
    readings.push(status === 'available'
      ? { key, kind, state: status, value, ...(unit && { unit }) }
      : { key, kind, state: status });
  }

  const inRange = (value, minimum, maximum = Infinity) =>
    Number.isFinite(value) && value >= minimum && value <= maximum ? value : undefined;
  const percent = value => inRange(value, 0, 100);
  const speed = state.speed;
  const heat = row.supportsHeat !== false;
  add('power', 'boolean', state.power);
  add('fan-speed', 'number', Number.isInteger(speed) && speed >= 0 && speed <= 10 ? speed : undefined);
  add('fan-auto', 'boolean', speed === 'AUTO' ? true : state.autoMode);
  add('oscillating', 'boolean', state.oscillation);
  add('night-mode', 'boolean', state.nightMode);
  add('air-temperature', 'number', inRange(env.temperature, -273.15), '°C');
  add('humidity', 'number', percent(env.humidity), '%');
  add('pm25', 'number', inRange(env.pm25, 0), 'µg/m³');
  add('pm10', 'number', inRange(env.pm10, 0), 'µg/m³');
  add('voc-index', 'number', inRange(env.voc, 0));
  add('no2-index', 'number', inRange(env.no2, 0));
  add('filter-life', 'number', percent(state.filterLife), '%');
  add('hepa-filter-life', 'number', percent(state.hepaFilterLife), '%');
  add('carbon-filter-life', 'number', percent(state.carbonFilterLife), '%');
  add('heating-mode', 'boolean', state.heatMode, undefined, heat);
  add('heating-target', 'number', inRange(state.heatTarget, -273.15), '°C', heat);
  return { id, name, readings };
}
