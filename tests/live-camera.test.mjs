import assert from 'node:assert/strict'
import test from 'node:test'
import {snapshotV2} from '../devices.mjs'
import {readCameras, validateCameras} from '../live/camera.mjs'

const alias = {id: 'porch', name: 'Porch'}
const camera = {...alias, path: 'north/high'}
const ready = {name: camera.path, ready: true}
const poll = (...items) => readCameras([camera], {fetchImpl: async () => Response.json({items})})

test('one fixed loopback poll maps main and alternate paths without exposing source details', async () => {
  const configs = [camera, {id: 'yard', name: 'Back', path: 'south', subPath: 'south-low'}]
  const items = [
    {...ready, recording: true, motionDetected: true, personDetected: true, framesPerSecond: 24,
      bytesReceived: 5000, source: {id: 'internal'}, readers: ['private']},
    {name: 'south', ready: false}, {name: 'south-low', ready: true},
  ]
  const calls = []
  const rows = await readCameras(configs, {fetchImpl: async (url, options) => {
    calls.push([url, options])
    return Response.json({itemCount: items.length, pageCount: 1, items})
  }})
  assert.equal(calls.length, 1)
  const [[url, {signal, ...options}]] = calls
  assert.equal(url, 'http://127.0.0.1:9997/v3/paths/list?itemsPerPage=1000')
  assert.ok(signal instanceof AbortSignal)
  assert.deepEqual(options, {method: 'GET', redirect: 'error', credentials: 'omit', cache: 'no-store'})
  assert.deepEqual(rows, [{...alias, streamAvailable: true}, {id: 'yard', name: 'Back', streamAvailable: true}])
  const {devices} = snapshotV2(rows.map(row => ({provider: 'camera', row})))
  assert.deepEqual(devices[0].readings.slice(1).map(r => r.state), Array(4).fill('unknown'))
})

test('default alternate, idle, absent and renamed cameras', async () => {
  assert.deepEqual(await poll({name: camera.path + '_sub', ready: true}), [{...alias, streamAvailable: true}])
  assert.deepEqual(await poll({...ready, ready: false}), [{...alias, streamAvailable: false}])
  assert.deepEqual(await poll({name: 'other', ready: true}), [alias])
  assert.deepEqual(await poll(), [alias])
  assert.deepEqual(validateCameras([{...camera, name: 'Front'}]),
    [{...camera, name: 'Front', subPath: camera.path + '_sub'}])
})

test('ambiguous or unsafe configuration fails before any request', async () => {
  let calls = 0
  const fetchImpl = () => { calls++ }
  for (const configs of [null, [], Array(1), Array(17).fill(camera), [null], [camera, camera],
    [camera, {...camera, id: 'other', path: camera.path + '_sub'}],
    ...[{id: 'bad id'}, {name: 'a|b'}, {name: 'a@b'}, {name: '192.0.2.1'}, {path: '../a'},
      {path: 'a//b'}, {path: 'a'.repeat(125)}, {subPath: camera.path}, {subPath: null},
      {url: 'other'}].map(change => [{...camera, ...change}])]) {
    await assert.rejects(readCameras(configs, {fetchImpl}), /Invalid camera configuration/)
  }
  assert.equal(calls, 0)
})

test('malformed, ambiguous, partial and stale tables cannot confirm a stream', async () => {
  for (const data of [null, {}, {items: [ready, ready]}, {items: [{...ready, ready: 'true'}]},
    {items: [ready, null]}, {items: [{...ready, stale: true}]}, {items: [ready], stale: true},
    {items: [ready], itemCount: 2}, {items: [ready], pageCount: 2}]) {
    assert.deepEqual(await readCameras([camera], {fetchImpl: async () => Response.json(data)}), [alias])
  }
})

test('poll errors, cached data, oversized bodies and cancellation return only public aliases', async () => {
  const data = {items: [ready]}
  for (const fetchImpl of [
    () => { throw Error('private error') },
    () => new Response('broken'),
    () => Response.json(data, {status: 302}),
    () => Response.json(data, {headers: {age: '5'}}),
    () => Response.json({...data, padding: ' '.repeat(1024 * 1024)}),
  ]) assert.deepEqual(await readCameras([camera], {fetchImpl}), [alias])

  const controller = new AbortController()
  const result = await readCameras([camera], {signal: controller.signal, fetchImpl: () => {
    controller.abort()
    return Response.json(data)
  }})
  assert.deepEqual(result, [alias])
})
