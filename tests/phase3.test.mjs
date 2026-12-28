import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as matter from '../adapters/matter.mjs';
import * as thermostat from '../adapters/thermostat.mjs';
import * as watermeter from '../adapters/watermeter.mjs';

for (const adapter of [matter, thermostat, watermeter]) {
  test(`${adapter.provider} preserves device identity and suppresses unavailable values`, () => {
    const [first, second] = adapter.examples;
    const initial = adapter.read(Object.freeze({ ...first }));
    assert.equal(initial.id, first.id);
    assert.equal(initial.name, first.name);
    assert.notEqual(adapter.read(second).id, initial.id);

    for (const [flags, state] of [
      [{ stale: true, online: true }, 'stale'],
      [{ stale: true, online: false }, 'offline'],
    ]) {
      const result = adapter.read({ ...first, ...flags, status: 'available' });
      assert.equal(result.readings.length, initial.readings.length);
      assert.deepEqual(result.readings.map(reading => reading.key), initial.readings.map(reading => reading.key));
      for (const reading of result.readings) {
        assert.equal(reading.state, state);
        assert.equal(Object.hasOwn(reading, 'value'), false);
      }
    }
  });
}

test('Matter keeps false occupancy, rejects invalid values and identifies unknown sensor types', () => {
  const { readings } = matter.read({
    id: 'soil1',
    name: 'Soil shelf',
    occupied: false,
    temperatureC: 0,
    humidityPercent: 101,
    illuminanceLux: '300',
  });
  assert.deepEqual(readings, [
    { key: 'temperatureC', kind: 'number', unit: '°C', state: 'available', value: 0 },
    { key: 'humidityPercent', kind: 'number', unit: '%', state: 'unknown' },
    { key: 'illuminanceLux', kind: 'number', unit: 'lx', state: 'unknown' },
    { key: 'occupied', kind: 'boolean', state: 'available', value: false },
  ]);
  const unsupported = { id: 'sensor2', name: 'Unknown sensor', voltage: 1.5 };
  assert.equal(matter.read(unsupported).readings[0].state, 'unsupported');
  assert.equal(matter.read({ ...unsupported, online: false }).readings[0].state, 'offline');
});

test('Thermostat preserves both targets in auto mode and omits missing readings', () => {
  const { readings } = thermostat.read(thermostat.examples[0]);
  assert.deepEqual(readings.map(reading => reading.value), [19.5, 42, 21, 25, 'auto']);
  const missing = thermostat.read({ ...thermostat.examples[1], mode: 'unrecognized', raw: 'fixture' });
  assert.deepEqual(missing, {
    id: 'hall2',
    name: 'Hall',
    readings: [
      { key: 'temperatureC', kind: 'number', unit: '°C', state: 'unknown' },
      { key: 'humidityPercent', kind: 'number', unit: '%', state: 'unknown' },
      { key: 'heatSetpointC', kind: 'number', unit: '°C', state: 'unknown' },
      { key: 'coolSetpointC', kind: 'number', unit: '°C', state: 'available', value: 24 },
      { key: 'mode', kind: 'text', state: 'unknown' },
    ],
  });
});

test('Water meter requires numeric confidence from 0.8 to 1 inclusive', () => {
  for (const confidence of [0.8, 1]) {
    const { readings } = watermeter.read({ ...watermeter.examples[0], confidence });
    assert.deepEqual(readings.map(reading => reading.value), [432.5, 0]);
  }
  for (const confidence of [undefined, -1, 0.799, 1.01, '0.9', NaN, Infinity]) {
    const { readings } = watermeter.read({ ...watermeter.examples[0], confidence });
    for (const reading of readings) {
      assert.equal(reading.state, 'unknown');
      assert.equal(Object.hasOwn(reading, 'value'), false);
    }
  }
});

test('Water meter checks the total and flow independently', () => {
  const first = watermeter.examples[0];
  const missingFlow = watermeter.read({ ...first, flowLitresPerMinute: Infinity });
  assert.deepEqual(missingFlow.readings.map(reading => reading.state), ['available', 'unknown']);
  const badTotal = watermeter.read({ ...first, totalLitres: -0.1 });
  assert.deepEqual(badTotal.readings.map(reading => reading.state), ['unknown', 'available']);
});
