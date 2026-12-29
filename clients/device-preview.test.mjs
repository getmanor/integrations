import assert from 'node:assert/strict'
import test from 'node:test'
import {presentV2} from './device-preview.mjs'

function snapshot(readings, overrides = {}) {
  return {schemaVersion: 2, devices: [{provider: 'example', id: 'unit-1', name: 'Workshop', readings, ...overrides}]}
}

function available(key, kind, value) {
  return {key, kind, value, state: 'available'}
}

test('renders available readings and describes unavailable states without a value', () => {
  const rows = presentV2(snapshot([
    {...available('co2', 'number', 0), unit: 'ppm'},
    available('power', 'boolean', false),
    available('mode', 'text', 'Eco'),
    {key: 'temp', kind: 'number', state: 'stale', unit: '°C'},
    {key: 'pressure', kind: 'number', state: 'offline'},
    {key: 'filter', kind: 'text', state: 'unknown'},
    {key: 'brightness', kind: 'number', state: 'unsupported'},
  ]))
  assert.deepEqual(rows, [
    'example/unit-1 | Workshop | co2 | available | 0 ppm',
    'example/unit-1 | Workshop | power | available | false',
    'example/unit-1 | Workshop | mode | available | Eco',
    'example/unit-1 | Workshop | temp | stale',
    'example/unit-1 | Workshop | pressure | offline',
    'example/unit-1 | Workshop | filter | unknown',
    'example/unit-1 | Workshop | brightness | unsupported',
  ])
})

test('renders numbers consistently across magnitude and precision', () => {
  const numbers = [-0, 21.7, -0.000001, 1e-7, 0.1 + 0.2, 1e12, Number.MAX_VALUE, Number.MIN_VALUE]
  const rows = presentV2(snapshot(numbers.map((number, index) => available('n' + index, 'number', number))))
  assert.deepEqual(rows.map(row => row.split(' | ').pop()),
    ['0', '21.7', '-0.000001', '1e-7', '0.3', '1e12', '1.79769313486e308', '4.94065645841e-324'])
})

test('rejects malformed readings instead of rendering invalid or cached values', () => {
  for (const reading of [
    null,
    {...available('sample', 'text', 'Eco'), state: 'broken'},
    {...available('sample', 'text', 'Eco'), state: 'offline'},
    {key: 'sample', kind: 'number', state: 'unknown', value: null},
    {key: 'sample', kind: 'number', state: 'available'},
    available('sample', 'number', Infinity),
    available('sample', 'boolean', 0),
    available('sample', 'boolean', 'false'),
    available('sample', 'text', 'unexpected | column'),
    available('sample', 'text', 'hidden\u{E0001}character'),
    {...available('sample', 'text', 'Eco'), unit: '%'},
    {...available('sample', 'number', 99), unit: null},
    available('sample\n', 'number', 99),
  ]) assert.throws(() => presentV2(snapshot([reading])), /Invalid v2 snapshot/)
})

test('rejects invalid snapshots, duplicate paths and duplicate keys', () => {
  const reading = available('sample', 'number', 99)
  const valid = snapshot([reading])
  for (const invalid of [
    null,
    {...valid, schemaVersion: '2'},
    {...valid, devices: {}},
    {...valid, devices: [...valid.devices, ...valid.devices]},
    snapshot([]),
    snapshot([reading, reading]),
    snapshot([reading], {id: 'unit-1\n'}),
  ]) assert.throws(() => presentV2(invalid), /Invalid v2 snapshot/)
})
