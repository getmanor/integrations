export const provider = 'fern'
export const capability = 'switch'
export const examples = [
  {id: 'desk', name: 'Desk lamp', status: {online: true, powered: false}},
  {id: 'shelf', name: 'Shelf lamp', status: {online: false, powered: true}},
]

export function read({id, name, status}) {
  const power = status.powered === true ? 'on' : status.powered === false ? 'off' : 'unknown'
  return {id, name, state: status.online === true ? power : 'offline'}
}

export function simulate(row, value) {
  return {...row, status: {...row.status, powered: value}}
}
