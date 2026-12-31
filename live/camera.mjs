// Opt-in host-side status only. No camera connection or media access.
const endpoint = 'http://127.0.0.1:9997/v3/paths/list?itemsPerPage=1000'
const maxBytes = 1024 * 1024
const validPath = value => typeof value === 'string' && value.length <= 128 &&
  /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(value)

export function validateCameras(configs) {
  const invalid = new TypeError('Invalid camera configuration')
  if (!Array.isArray(configs) || configs.length < 1 || configs.length > 16) throw invalid
  const ids = new Set()
  const paths = new Set()
  return Array.from(configs, config => {
    if (!config || Object.getPrototypeOf(config) !== Object.prototype ||
        !['id', 'name', 'path'].every(k => Object.hasOwn(config, k)) ||
        Object.keys(config).some(k => !['id', 'name', 'path', 'subPath'].includes(k))) throw invalid
    const {id, name, path} = config
    if (!validPath(path)) throw invalid
    const subPath = Object.hasOwn(config, 'subPath') ? config.subPath : path + '_sub'
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,48}$/.test(id) || ids.has(id) ||
        typeof name !== 'string' || !name.trim() || name.length > 60 ||
        /[|@:/\\\p{Cc}\p{Cf}\u2028\u2029]/u.test(name) || /\b(?:\d{1,3}\.){3}\d{1,3}\b/.test(name) ||
        !validPath(subPath) || path === subPath ||
        paths.has(path) || paths.has(subPath)) throw invalid
    ids.add(id)
    paths.add(path)
    paths.add(subPath)
    return {id, name, path, subPath}
  })
}

async function pathTable(fetchImpl, signal) {
  signal.throwIfAborted()
  const response = await fetchImpl(endpoint, {
    method: 'GET', redirect: 'error', credentials: 'omit', cache: 'no-store', signal,
  })
  if (response.status !== 200 || response.redirected || Number(response.headers.get('age')) !== 0 ||
      Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel()
    return null
  }

  // Count decoded bytes even for chunked or compressed responses.
  const decoder = new TextDecoder('utf-8', {fatal: true})
  let bytes = 0
  let json = ''
  for await (const chunk of response.body) {
    signal.throwIfAborted()
    bytes += chunk.byteLength
    if (bytes > maxBytes) return null
    json += decoder.decode(chunk, {stream: true})
  }
  const body = JSON.parse(json + decoder.decode())
  if (!Array.isArray(body?.items) || body.items.length > 1000 || (body.stale !== undefined && body.stale !== false) ||
      (body.itemCount !== undefined && body.itemCount !== body.items.length) ||
      (body.pageCount !== undefined && body.pageCount !== 1 &&
        !(body.pageCount === 0 && body.items.length === 0))) return null
  const paths = new Map()
  for (const item of body.items) {
    if (typeof item?.name !== 'string' || !item.name || paths.has(item.name) ||
        typeof item.ready !== 'boolean' || (item.stale !== undefined && item.stale !== false)) return null
    paths.set(item.name, item.ready)
  }
  return paths
}

// Hosts may inject an authenticated Fetch implementation. It must honor signal
// and return a fresh Response. A failed poll never reuses a previous reading.
export async function readCameras(configs, {fetchImpl = globalThis.fetch, signal} = {}) {
  const cameras = validateCameras(configs)
  const timeout = AbortSignal.timeout(1500)
  const deadline = signal ? AbortSignal.any([signal, timeout]) : timeout
  let paths
  try {
    paths = await pathTable(fetchImpl, deadline)
    deadline.throwIfAborted()
  } catch {
    paths = null
  }
  return cameras.map(({id, name, path, subPath}) => {
    const row = {id, name}
    // An idle path is not evidence of a disconnected camera. Absence is unknown.
    if (paths?.has(path) || paths?.has(subPath)) {
      row.streamAvailable = paths.get(path) === true || paths.get(subPath) === true
    }
    return row
  })
}
