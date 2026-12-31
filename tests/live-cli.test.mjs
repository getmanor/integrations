import assert from 'node:assert/strict'
import test from 'node:test'
import {chmodSync, linkSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {run} from '../live/cli.mjs'

const plug = {id: 'table', name: 'Lamp', host: '10.30.10.2', kind: 'plug'}
const fingerprint = 'c'.repeat(64)
const paired = {...plug, expectedId: fingerprint, allowControl: true}
const sample = {state: 'available', fingerprint, power: false}
function temporary(t, config = {tplink: [plug]}) {
  const dir = mkdtempSync(join(tmpdir(), 'device-host-'))
  t.after(() => rmSync(dir, {recursive: true, force: true}))
  const file = join(dir, 'test.json')
  writeFileSync(file, JSON.stringify(config), {mode: 0o600})
  return file
}

test('pairing saves identity privately and does not enable controls', async t => {
  const file = temporary(t)
  const calls = []
  const options = {exchange: async request => { calls.push(request); return sample }}
  const response = await run(['pair', file, 'table'], options)
  assert.deepEqual(response, {paired: true, id: 'table'})
  assert.equal(statSync(file).mode & 0o777, 0o600)
  const saved = JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(saved.tplink[0].expectedId, fingerprint)
  assert.equal(saved.tplink[0].allowControl, false)
  await assert.rejects(run(['pair', file, 'table'], options), /unpaired/)
  await assert.rejects(run(['set', file, 'table', 'power', 'on', '--apply'], options), /disabled/)
  const data = await run(['read', file], options)
  assert.equal(data.devices[0].readings[0].value, false)
  assert.doesNotMatch(JSON.stringify(data), /10\.30|ccccc|expectedId|host/)
  assert.deepEqual(calls, [{host: plug.host, kind: 'plug'}, {host: plug.host, kind: 'plug', expectedId: fingerprint}])
})

test('invalid or changed configuration never replaces a concurrent edit', async t => {
  const file = temporary(t)
  const changes = JSON.stringify({tplink: [{...plug, name: 'Changed'}]})
  await assert.rejects(run(['pair', file, plug.id], {exchange: async () => {
    writeFileSync(file, changes)
    return sample
  }}), /Could not save/)
  assert.equal(readFileSync(file, 'utf8'), changes)
  chmodSync(file, 0o644)
  await assert.rejects(run(['read', file]), /private/)
  chmodSync(file, 0o600)
  symlinkSync(file, file + '.sym')
  await assert.rejects(run(['read', file + '.sym']), /private/)
  linkSync(file, file + '.hard')
  await assert.rejects(run(['read', file]), /private/)
  const other = temporary(t)
  writeFileSync(other, 'sensitive invalid config')
  await assert.rejects(run(['read', other]), {message: 'Invalid configuration JSON'})
  writeFileSync(other, 'x'.repeat(16_385))
  await assert.rejects(run(['read', other]), /private/)
})

test('set requires explicit application, strict values and a verified response', async t => {
  const file = temporary(t, {tplink: [paired]})
  const writes = []
  const options = {exchange: async request => { writes.push(request.command); return {...sample, power: true} }}
  for (const args of [[], ['set', file, 'table', 'power', 'on'], ['set', file, 'table', 'power', 'true', '--apply'],
    ['set', file, 'table', 'brightness', '0', '--apply'], ['read', file, 'extra']]) {
    await assert.rejects(run(args, options))
  }
  const data = await run(['set', file, 'table', 'power', 'on', '--apply'], options)
  assert.equal(data.readings[0].value, true)
  assert.deepEqual(writes, [{key: 'power', value: true}])
})

test('a camera-only setup uses one local HTTP request and requires no Python', async t => {
  const file = temporary(t, {cameras: [{id: 'cam', name: 'Front', path: 'private-path'}]})
  const calls = []
  const server = createServer((req, res) => {
    calls.push([req.method, req.url])
    res.writeHead(200, {'content-type': 'application/json'})
    res.end(JSON.stringify({itemCount: 1, pageCount: 1, items: [{name: 'private-path', ready: true}]}))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close(); server.closeAllConnections() })
  const data = await run(['read', file], {
    fetchImpl: (endpoint, options) => {
      const url = new URL(endpoint)
      url.port = String(server.address().port)
      return fetch(url, options)
    },
  })
  assert.deepEqual(calls, [['GET','/v3/paths/list?itemsPerPage=1000']])
  assert.equal(data.devices[0].readings[0].value, true)
  assert.doesNotMatch(JSON.stringify(data), /private-path/)
})
