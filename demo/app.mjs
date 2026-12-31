import {applySimulation, examples, snapshotV2} from '../devices.mjs'

const byId = id => document.getElementById(id)
const stateLabel = {offline:'Offline', stale:'Stale', unknown:'Unknown', unsupported:'Unsupported'}
const names = {
  streamAvailable:'Stream available', recording:'Recording', personDetected:'Person detected',
  motionDetected:'Motion detected', framesPerSecond:'Frame rate',
}
let entries = examples()

function make(tag, text, className) {
  const element = document.createElement(tag)
  if (text != null) element.textContent = text
  if (className) element.className = className
  return element
}

function update(device, key, value, focusId) {
  try {
    const next = applySimulation({provider:device.provider, id:device.id, key, value}, entries)
    entries = next.entries
    render()
    byId(focusId)?.focus({preventScroll:true})
    const result = key === 'power' ? (value ? 'on' : 'off') : value + '%'
    byId('message').textContent = device.name + ' set to ' + result + '.'
  } catch {
    byId('message').textContent = 'This sample is unavailable. Reset the examples to try again.'
  }
}

function powerControls(device, panel, title) {
  const power = device.readings.find(r => r.key === 'power')
  const light = device.readings.find(r => r.key === 'brightness')
  const toggle = make('button', power.state === 'available' ? (power.value ? 'On' : 'Off') : stateLabel[power.state], 'switch')
  toggle.type = 'button'
  toggle.id = device.id + '-power'
  toggle.setAttribute('aria-label', device.name + ' power')
  toggle.disabled = power.state !== 'available'
  if (!toggle.disabled) {
    toggle.setAttribute('aria-pressed', String(power.value))
    toggle.addEventListener('click', () => update(device, 'power', !power.value, toggle.id))
  }
  title.append(toggle)
  if (!light) return
  const label = make('label', 'Brightness', 'level')
  const input = make('input')
  input.id = device.id + '-brightness'
  input.type = 'range'
  input.min = '1'
  input.max = '100'
  input.disabled = light.state !== 'available'
  input.setAttribute('aria-label', device.name + ' brightness')
  const output = make('output')
  if (!input.disabled) {
    input.value = String(light.value)
    const refresh = () => {
      output.textContent = input.value + '%'
      input.setAttribute('aria-valuetext', input.value + '%')
    }
    refresh()
    input.addEventListener('input', refresh)
    input.addEventListener('change', () => update(device, 'brightness', input.valueAsNumber, input.id))
    label.append(input)
  } else output.textContent = stateLabel[light.state]
  label.append(output)
  panel.append(label)
}

function readOnlyReadings(device, panel, title) {
  if (device.readings.every(r => r.state === 'offline')) {
    title.append(make('span','Offline','offline'))
    return
  }
  const list = make('dl')
  for (const reading of device.readings) {
    const value = reading.state !== 'available' ? stateLabel[reading.state]
      : reading.kind === 'boolean' ? (reading.value ? 'Yes' : 'No') : String(reading.value) + (reading.unit ? ' ' + reading.unit : '')
    list.append(make('dt',Object.hasOwn(names, reading.key) ? names[reading.key] : reading.key), make('dd',value))
  }
  panel.append(list)
}

function render() {
  const snapshot = snapshotV2(entries)
  byId('snapshot').textContent = JSON.stringify(snapshot,null,2)
  const groups = new Map([['camera', byId('camera')], ['tplink', byId('tplink')]])
  for (const group of groups.values()) group.replaceChildren()
  const grid = document.querySelector('.grid')
  for (const section of grid.querySelectorAll('[data-adapter]')) section.remove()
  for (const device of snapshot.devices) {
    // New adapters can reuse local device IDs. Keep their nodes and controls separate.
    if (!groups.has(device.provider)) {
      const section = make('section')
      section.dataset.adapter = device.provider
      const heading = make('h2', device.provider)
      heading.append(make('small', 'Read-only'))
      const group = make('div')
      section.append(heading, group)
      grid.append(section)
      groups.set(device.provider, group)
    }
    const panel = make('article')
    const title = make('div', null, 'title')
    const label = make('h3', device.name)
    label.append(make('code',device.id))
    title.append(label)
    panel.append(title)
    if (device.provider === 'tplink') powerControls(device,panel,title)
    else readOnlyReadings(device,panel,title)
    groups.get(device.provider).append(panel)
  }
}

byId('reset').addEventListener('click', () => {
  entries = examples()
  render()
  byId('message').textContent = 'Examples reset.'
})
render()
