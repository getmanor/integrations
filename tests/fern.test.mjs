import test from 'node:test'
import assert from 'node:assert/strict'
import {snapshot, simulate} from '../lab.mjs'

test('Fern only accepts writes to its online switch', () => {
  const before = snapshot()
  const devices = before.devices.filter(device => device.provider === 'fern')
  assert.deepEqual(devices.map(device => device.state), ['off', 'offline'])
  const command = {provider: 'fern', id: 'desk', action: 'setPower', value: true}
  assert.equal(simulate(command).state, 'on')
  assert.throws(() => simulate({...command, id: 'shelf'}), /Unavailable/)
  assert.deepEqual(snapshot(), before)
})
