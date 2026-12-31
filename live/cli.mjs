// Explicit local actions only. No server, discovery or automatic writes.
import {constants as flags, closeSync, fstatSync, fsyncSync, openSync, readSync, realpathSync,
  renameSync, unlinkSync, writeFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {basename, dirname, join, relative, resolve, sep} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {control, pair, readHome, validateHome} from './host.mjs'

const kit = realpathSync(fileURLToPath(new URL('../', import.meta.url)))
const usage = 'Use read FILE, pair FILE ID, or set FILE ID power on|off --apply / set FILE ID brightness 1..100 --apply'
const privateFile = 'Use a private, owner-only configuration file outside the checkout (mode 0600)'
const limit = 16 * 1024

function load(file) {
  try {
    const path = join(realpathSync(dirname(resolve(file))), basename(file))
    if (!relative(kit, path).startsWith('..' + sep) || !process.getuid) throw Error()
    const fd = openSync(path, flags.O_RDONLY | flags.O_NOFOLLOW | flags.O_NONBLOCK)
    try {
      const stat = fstatSync(fd)
      if (!stat.isFile() || stat.uid !== process.getuid() || stat.nlink !== 1 ||
          (stat.mode & 0o7777) !== 0o600 || !stat.size || stat.size > limit) throw Error()
      const bytes = Buffer.alloc(limit + 1)
      let count = 0, size
      do {
        size = readSync(fd, bytes, count, bytes.length - count, null)
        count += size
      } while (size && count <= limit)
      if (count !== stat.size) throw Error()
      return {path, bytes: bytes.subarray(0, count), inode: stat.ino}
    } finally { closeSync(fd) }
  } catch { throw Error(privateFile) }
}

function saveBinding(original, config) {
  const bytes = Buffer.from(JSON.stringify(config, null, 2) + '\n')
  if (bytes.length > limit) throw Error('Configuration too large')
  const temporary = join(dirname(original.path), '.pair-' + randomUUID())
  let created = false
  try {
    const fd = openSync(temporary, 'wx', 0o600)
    created = true
    try {
      writeFileSync(fd, bytes)
      fsyncSync(fd)
    } finally { closeSync(fd) }
    const current = load(original.path)
    if (current.inode !== original.inode || !current.bytes.equals(original.bytes)) throw Error()
    renameSync(temporary, original.path)
    created = false
  } catch { throw Error('Could not save pairing. Check the local configuration and try again.') }
  finally {
    if (created) {
      try { unlinkSync(temporary) } catch { /* Keep private if cleanup fails. */ }
    }
  }
}

export async function run(args, options) {
  const [action, file, id, key, raw, apply] = args
  const reading = action === 'read' && args.length === 2
  const pairing = action === 'pair' && args.length === 3
  const setting = action === 'set' && args.length === 6 && apply === '--apply' &&
    ((key === 'power' && (raw === 'on' || raw === 'off')) ||
      (key === 'brightness' && /^([1-9][0-9]?|100)$/.test(raw)))
  if (!reading && !pairing && !setting) throw Error(usage)
  const source = load(file)
  let config
  try { config = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(source.bytes)) }
  catch { throw Error('Invalid configuration JSON') }
  validateHome(config)
  if (reading) return readHome(config, options)
  if (pairing) {
    const next = await pair(config, id, options)
    saveBinding(source, next)
    return {paired: true, id}
  }
  const value = key === 'power' ? raw === 'on' : Number(raw)
  return control(config, {provider: 'tplink', id, key, value}, options)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(await run(process.argv.slice(2)), null, 2)) }
  catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
