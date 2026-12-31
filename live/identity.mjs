// The local host assigns these aliases. They are the only labels sent to clients.
export function publicAlias(id, name) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,48}$/.test(id) &&
    typeof name === 'string' && name.trim().length > 0 && name.length <= 60 &&
    !/[|@:/\\\p{Cc}\p{Cf}\u2028\u2029]/u.test(name) && !/\b(?:\d{1,3}\.){3}\d{1,3}\b/.test(name)
}
