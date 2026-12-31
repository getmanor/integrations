import assert from 'node:assert/strict';
import test from 'node:test';
import * as camera from '../adapters/camera.mjs';

const [porch, garden] = camera.examples;

test('camera examples are read-only with stable public IDs and independent readings', () => {
  assert.equal(camera.provider, 'camera');
  assert.equal('simulate' in camera, false);
  assert.deepEqual(camera.examples.map(row => camera.read(row).id), ['camera-a', 'camera-b']);
  const row = Object.freeze({ ...porch, name: 'Entry', endpoint: 'private', address: 'private',
    image: 'private', vendorId: 'private', metadata: { location: 'private' } });
  assert.deepEqual(camera.read(row), {
    id: 'camera-a', name: 'Entry',
    readings: [
      { key: 'streamAvailable', kind: 'boolean', state: 'available', value: true },
      { key: 'recording', kind: 'boolean', state: 'available', value: true },
      { key: 'personDetected', kind: 'boolean', state: 'available', value: false },
      { key: 'motionDetected', kind: 'boolean', state: 'available', value: true },
      { key: 'framesPerSecond', kind: 'number', state: 'available', unit: 'fps', value: 24 },
    ],
  });
});

test('offline and stale samples keep the same keys and omit every retained value', () => {
  for (const [row, state] of [[garden, 'offline'], [{ ...garden, stale: true }, 'offline'],
    [{ ...porch, stale: true }, 'stale']]) {
    const expected = camera.read(porch).readings.map(({ value, ...reading }) => ({ ...reading, state }));
    assert.deepEqual(camera.read(row).readings, expected);
  }
});

test('an online camera may have no stream and zero observed frames', () => {
  const row = { ...porch, streamAvailable: false, recording: false, motionDetected: false, framesPerSecond: 0 };
  assert.deepEqual(camera.read(row).readings.map(r => r.value), [false, false, false, false, 0]);
});

test('missing and invalid samples stay unknown without hiding valid observations', () => {
  for (const framesPerSecond of [undefined, -1, NaN, Infinity, '24']) {
    const row = { id: 'camera-c', name: 'Gate', recording: 1, personDetected: 'false',
      motionDetected: true, framesPerSecond };
    for (const reading of camera.read(row).readings) {
      if (reading.key === 'motionDetected') assert.equal(reading.value, true);
      else {
        assert.equal(reading.state, 'unknown');
        assert.equal(Object.hasOwn(reading, 'value'), false);
      }
    }
  }
});
