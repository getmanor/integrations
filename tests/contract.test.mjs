import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdtempSync, mkdirSync, copyFileSync, readFileSync, readdirSync, rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {spawnSync} from 'node:child_process'
import {simulate, snapshot} from '../lab.mjs'
import * as sensor from '../providers/frost.mjs'
import * as fern from '../providers/fern.mjs'
import {present} from '../clients/web-preview.mjs'

test('all registered examples can be rendered and all sensors are read-only', () => {
  const data = snapshot()
  assert.equal(present(data).length, data.devices.length)
  for (const {id, provider, capability} of data.devices) {
    if (capability === 'temperature') {
      assert.throws(() => simulate({action: 'setPower', id, provider, value: true}), /Unavailable/)
    }
  }
})
test('offline or unknown states cannot leak old readings', () => {
  const rows = snapshot([sensor]).devices
  assert.equal(rows[0].celsiusTenths, 215)
  assert.equal(rows[1].celsiusTenths, -3)
  assert.deepEqual(rows.slice(2).map(r => r.state), ['offline', 'unknown'])
  assert.ok(rows.slice(2).every(r => !Object.hasOwn(r, 'celsiusTenths')))
})
test('reject inconsistent capabilities, commands and unconfirmed changes', () => {
  for (const a of [
    {...sensor, simulate: () => {}}, {...fern, capability: 'door'}, {...sensor, examples: []},
    {...sensor, read: r => ({...sensor.read(r), celsiusTenths: 5.1})},
    {...fern, read: r => ({...fern.read(r), name: 'bad | name'})},
    {...fern, read: r => ({...fern.read(r), id: '../x'})},
  ]) assert.throws(() => snapshot([a]), /Invalid/)
  const command = {provider: 'fern', id: 'desk', action: 'setPower', value: true}
  assert.throws(() => simulate(command, [{...fern, simulate: original => original}]), /unconfirmed/)
})
test('starter creates both types, refuses overwrites and never edits the catalog', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'manor-kit-'))
  t.after(() => rmSync(dir, {recursive: true, force: true}))
  copyFileSync(new URL('../create.mjs', import.meta.url), join(dir, 'create.mjs'))
  mkdirSync(join(dir, 'providers'))
  const create = (...args) => spawnSync(process.execPath, ['create.mjs', ...args], {cwd: dir})
  for (const [id, kind] of [['blue-sky', 'switch'], ['valley', 'temperature']]) {
    assert.equal(create(id, kind).status, 0)
    const filename = join(dir, 'providers', id + '.mjs')
    const before = readFileSync(filename)
    const a = await import(pathToFileURL(filename))
    assert.equal(snapshot([a]).devices[0].capability, kind)
    assert.equal(create(id, 'switch').status, 1)
    assert.deepEqual(readFileSync(filename), before)
  }
  for (const input of [['../other', 'switch'], ['x', 'lock'], ['1', 'switch'], ['a\nb','switch']]) {
    assert.equal(create(...input).status, 1)
  }
  assert.deepEqual(readdirSync(dir).sort(), ['create.mjs', 'providers'])
})
