import {snapshotV2} from '../devices.mjs'
import {readCameras, validateCameras} from './camera.mjs'
import {controlLight, pairLight, readLights, validateLights} from './tplink.mjs'

// One host-owned configuration per home. Never accept it from a client.
export function validateHome(config) {
  if (!config || Object.getPrototypeOf(config) !== Object.prototype ||
      Object.keys(config).some(key => !['tplink', 'cameras'].includes(key))) throw Error('Invalid configuration')
  const {tplink = [], cameras = []} = config
  const lights = validateLights(tplink)
  const paths = Array.isArray(cameras) && !cameras.length ? [] : validateCameras(cameras)
  if (!lights.length && !paths.length) throw Error('Configure at least one device')
  return {tplink: lights, cameras: paths}
}

// Only a trusted recorder or detector can supply these observations. An
// open stream alone says nothing about recording, detections or frame rate.
function addObservations(rows, cameras, observations, now) {
  if (!Array.isArray(observations) || observations.length > 16) return
  for (const [index, row] of rows.entries()) {
    const matches = observations.filter(obs => obs?.id === row.id && obs.path === cameras[index].path)
    if (matches.length !== 1) continue
    const sample = matches[0]
    if (!Number.isSafeInteger(sample.observedAt) || sample.observedAt > now ||
        now - sample.observedAt > 45_000 || (Object.hasOwn(sample, 'stale') && sample.stale !== false)
        || (Object.hasOwn(sample, 'online') && sample.online !== true)) continue
    for (const key of ['recording','motionDetected','personDetected','framesPerSecond']) {
      if (Object.hasOwn(sample, key)) row[key] = sample[key]
    }
  }
}

// All reads are opt-in. The ordinary demo never imports this entry point.
export async function readHome(config, {exchange, fetchImpl, signal, observations} = {}) {
  const {tplink, cameras} = validateHome(config)
  // Keep a slow provider from holding the other one's fresh state past its
  // validity window. The deadline also stops starting queued Python workers.
  const deadline = AbortSignal.timeout(45_000)
  const combined = signal ? AbortSignal.any([signal, deadline]) : deadline
  const [lights, rows] = await Promise.all([
    readLights(tplink, {exchange, signal: combined}),
    cameras.length ? readCameras(cameras, {fetchImpl, signal: combined}) : [],
  ])
  if (signal?.aborted) throw Error('Read cancelled')
  if (deadline.aborted) {
    for (const row of [...lights, ...rows]) row.stale = true
  } else addObservations(rows, cameras, observations, Date.now())
  return snapshotV2([
    ...lights.map(row => ({provider: 'tplink', row})),
    ...rows.map(row => ({provider: 'camera', row})),
  ])
}

export async function pair(config, id, options) {
  const {tplink} = validateHome(config)
  const updated = await pairLight(tplink, id, options)
  return {...config, tplink: updated}
}

export async function control(config, command, options) {
  const {tplink} = validateHome(config)
  return controlLight(tplink, command, options)
}
