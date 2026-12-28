import {writeFileSync} from 'node:fs'

const [id, kind, ...other] = process.argv.slice(2)
if (!id || !/^[a-z][a-z0-9-]{0,38}$/.test(id) || !['switch', 'temperature'].includes(kind) || other.length) {
  console.error('Usage: node create.mjs <lowercase-provider-id> <switch|temperature>')
  process.exit(1)
}

const body = kind === 'switch' ? `export const examples = [
  {key: 'a', label: 'Desk light', online: true, on: false},
  {key: 'b', label: 'Wall light', online: false, on: true},
]

export function read(row) {
  const state = row.on === true ? 'on' : row.on === false ? 'off' : 'unknown'
  return {id: row.key, name: row.label, state: row.online === true ? state : 'offline'}
}

export function simulate(row, value) {
  return {...row, on: value}
}
` : `export const examples = [
  {key: 'a', label: 'Kitchen', online: true, value: 212},
  {key: 'b', label: 'Office', online: false, value: 210},
]

export function read(row) {
  const identity = {id: row.key, name: row.label}
  if (row.online !== true) return {...identity, state: 'offline'}
  if (row.value == null) return {...identity, state: 'unknown'}
  return {...identity, state: 'available', celsiusTenths: row.value}
}
`

const path = './providers/' + id + '.mjs'
const source = `export const provider = '${id}'
export const capability = '${kind}'
${body}`
try {
  writeFileSync(new URL(path, import.meta.url), source, {flag: 'wx'})
} catch (error) {
  if (error.code !== 'EEXIST') throw error
  console.error('Provider file already exists. Choose another ID.')
  process.exit(1)
}
console.log(`Created ${path}. Add this line to catalog.mjs and include adapter_${id.replaceAll('-', '_')} in adapters:
import * as adapter_${id.replaceAll('-', '_')} from '${path}'
Then run node --test and node preview.mjs.`)
