import assert from 'node:assert/strict';
import test from 'node:test';
import * as dyson from '../adapters/dyson.mjs';
import * as lg from '../adapters/lg.mjs';
import * as ge from '../adapters/geappliances.mjs';
import * as bhyve from '../adapters/bhyve.mjs';

const adapters = [dyson, lg, ge, bhyve];
const identifier = /^[A-Za-z0-9_-]{1,48}$/;

function byKey(adapter, row, key) {
  const reading = adapter.read(row).readings.find(item => item.key === key);
  assert.ok(reading, `Missing ${key}`);
  return reading;
}

for (const adapter of adapters) {
  test(`${adapter.provider} examples meet contract and keep stable identities`, () => {
    const ids = new Set();
    for (const example of adapter.examples) {
      const original = structuredClone(example);
      const output = adapter.read(example);
      assert.deepEqual(example, original);
      assert.deepEqual(adapter.read(original), output);
      assert.match(output.id, identifier);
      assert.ok(output.name.length > 0 && output.name.length <= 60);
      assert.ok(!ids.has(output.id));
      ids.add(output.id);
      assert.equal(adapter.read({ ...example, name: 'Renamed' }).id, output.id);
      assert.ok(output.readings.length >= 1 && output.readings.length <= 32);
      assert.equal(new Set(output.readings.map(({ key }) => key)).size, output.readings.length);
      for (const { key, kind, state, value, unit } of output.readings) {
        assert.match(key, identifier);
        assert.ok(['number', 'boolean', 'text'].includes(kind));
        assert.ok(['available', 'unknown', 'offline', 'stale', 'unsupported'].includes(state));
        if (state === 'available') {
          if (kind === 'number') assert.ok(Number.isFinite(value));
          if (kind === 'boolean') assert.equal(typeof value, 'boolean');
          if (kind === 'text') assert.ok(typeof value === 'string' && value.length > 0 && value.length <= 60);
        } else {
          assert.equal(value, undefined);
        }
        if (unit !== undefined) {
          assert.equal(kind, 'number');
          assert.ok(typeof unit === 'string' && unit.length <= 12);
        }
      }
    }
    assert.throws(() => adapter.read({ id: 'bad/id' }), TypeError);
  });

  test(`${adapter.provider} suppresses all cached values behind global freshness flags`, () => {
    const [example] = adapter.examples;
    for (const [flags, expected] of [
      [{ stale: true, online: true }, 'stale'],
      [{ online: false }, 'offline'],
      [{ stale: true, online: false }, 'offline'],
    ]) {
      for (const reading of adapter.read({ ...example, ...flags }).readings) {
        assert.equal(reading.state, expected);
        assert.equal(Object.hasOwn(reading, 'value'), false);
      }
    }
  });
}

test('Dyson distinguishes air temperature, heating target, auto speed and unavailable metrics', () => {
  const [purifier, heater] = dyson.examples;
  assert.equal(byKey(dyson, purifier, 'fan-auto').value, true);
  assert.equal(byKey(dyson, purifier, 'fan-speed').state, 'unknown');
  assert.equal(byKey(dyson, purifier, 'heating-target').state, 'unsupported');
  assert.equal(byKey(dyson, heater, 'air-temperature').value, 20.4);
  assert.equal(byKey(dyson, heater, 'heating-target').value, 23);
  assert.equal(byKey(dyson, { ...heater, connected: false }, 'air-temperature').state, 'offline');
  const incomplete = { ...heater, environmental: { humidity: 150, pm25: '5', pm10: -1 } };
  for (const key of ['humidity', 'pm25', 'pm10']) {
    assert.equal(byKey(dyson, incomplete, key).state, 'unknown');
  }
});

test('Dyson labels valid Celsius and particulate readings and omits out-of-range values', () => {
  const [, heater] = dyson.examples;
  const environmental = { temperature: 21.5, humidity: 0, pm25: 0, pm10: 15, voc: 2 };
  const state = { ...heater.state, heatTarget: 23, filterLife: 100 };
  const row = { ...heater, environmental, state };
  for (const [key, value, unit] of [
    ['air-temperature', 21.5, '°C'], ['heating-target', 23, '°C'],
    ['humidity', 0, '%'], ['pm25', 0, 'µg/m³'], ['pm10', 15, 'µg/m³'],
    ['voc-index', 2, undefined], ['filter-life', 100, '%'],
  ]) {
    assert.deepEqual(byKey(dyson, row, key), { key, kind: 'number', state: 'available', value, ...(unit && { unit }) });
  }

  const invalid = {
    ...row,
    environmental: { temperature: -274, humidity: 101, pm25: -1, pm10: Infinity, voc: -1, no2: NaN },
    state: { ...state, heatTarget: -300, filterLife: -1 },
  };
  assert.ok(dyson.read(invalid).readings
    .filter(item => ['air-temperature', 'heating-target', 'humidity', 'pm25', 'pm10',
      'voc-index', 'no2-index', 'filter-life'].includes(item.key))
    .every(item => item.state === 'unknown' && !Object.hasOwn(item, 'value')));
});

test('LG parses reported durations and keeps missing operations unknown', () => {
  const [washer, dryer, combo] = lg.examples;
  assert.equal(byKey(lg, washer, 'cycle-remaining').value, 72);
  assert.equal(byKey(lg, dryer, 'cycle-remaining').value, 24);
  assert.equal(byKey(lg, combo, 'power').value, false);
  const unreported = { ...washer, currentState: 'UNKNOWN', isPoweredOn: true };
  assert.equal(byKey(lg, unreported, 'power').state, 'unknown');
  assert.equal(byKey(lg, unreported, 'cycle-remaining').state, 'unknown');

  const rawState = [
    ...combo.rawState,
    { location: { locationName: 'MINI' }, runState: { currentState: 'START' }, timer: { remainHour: 0, remainMinute: 17 } },
  ];
  assert.equal(byKey(lg, { ...combo, rawState }, 'cycle-remaining').state, 'unknown');
  assert.equal(byKey(lg, { ...combo, rawState, location: 'MINI' }, 'cycle-remaining').value, 17);
  assert.equal(byKey(lg, { ...combo, location: 'MINI' }, 'power').state, 'unknown');
  assert.equal(byKey(lg, { ...combo, kind: 'refrigerator' }, 'operation').state, 'unsupported');
});

test('GE Appliances preserves setpoints, doors, cavity identities, and confirmed cycle status', () => {
  const [fridge, range, dishwasher, cooktop] = ge.examples;
  assert.equal(byKey(ge, fridge, 'fridge-temperature').value, 39);
  assert.equal(byKey(ge, fridge, 'fridge-temperature').unit, '°F');
  assert.equal(byKey(ge, { ...fridge, refrigerator: { fridgeTempF: -500 } }, 'fridge-temperature').state, 'unknown');
  assert.equal(byKey(ge, fridge, 'fridge-target').value, 37);
  assert.equal(byKey(ge, fridge, 'freezer-target').value, 0);
  assert.equal(byKey(ge, fridge, 'freezer-door-open').value, false);
  assert.equal(byKey(ge, fridge, 'drawer-door-open').state, 'unknown');
  assert.equal(byKey(ge, range, 'upper-temperature').unit, '°F');
  assert.equal(byKey(ge, range, 'upper-target').value, 375);
  assert.equal(byKey(ge, range, 'lower-cooking').value, false);
  assert.equal(byKey(ge, cooktop, 'cooktop-on').value, false);
  assert.equal(byKey(ge, dishwasher, 'phase').value, 'washing');
  assert.equal(byKey(ge, dishwasher, 'leak-detected').state, 'unknown');
  const idle = { ...dishwasher, dishwasher: { ...dishwasher.dishwasher, state: 'idle' } };
  assert.equal(byKey(ge, idle, 'operation').value, 'idle');
  assert.equal(byKey(ge, idle, 'cycle-remaining').state, 'unknown');
});

test('B-hyve station keys stay stable, with remaining time limited to the active station', () => {
  const [garden, orchard] = bhyve.examples;
  assert.equal(byKey(bhyve, garden, 'station-1-watering').value, false);
  assert.equal(byKey(bhyve, garden, 'station-2-watering').value, true);
  assert.equal(byKey(bhyve, garden, 'active-station').value, 2);
  assert.deepEqual(byKey(bhyve, garden, 'station-remaining'), {
    key: 'station-remaining', kind: 'number', state: 'available', value: 85, unit: 's',
  });
  assert.equal(byKey(bhyve, orchard, 'station-1-watering').value, false);
  assert.equal(byKey(bhyve, orchard, 'reported-rain-delay').value, 12);
  const unknown = { ...garden, status: undefined, zones: [{ station: 1, is_watering: false }] };
  assert.equal(byKey(bhyve, unknown, 'station-1-watering').state, 'unknown');
  assert.equal(byKey(bhyve, unknown, 'station-remaining').state, 'unknown');

  const zones = Array.from({ length: 30 }, (_, i) => ({ station: i + 1 }));
  assert.equal(bhyve.read({ ...garden, zones }).readings.length, 32);
  assert.deepEqual(bhyve.read({ ...garden, zones: [...zones].reverse() }), bhyve.read({ ...garden, zones }));
});
