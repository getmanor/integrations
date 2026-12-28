import {examples, mapDevice, simulateV2, snapshotV2} from '../devices.mjs'
import {simulate as simulateHue} from '../adapters/hue.mjs'
import {simulate as simulateTPLink} from '../adapters/tplink.mjs'

const phases = [
  {title: 'Environment & lighting', adapters: [['airthings', 'Airthings'], ['tplink', 'TP-Link'], ['hue', 'Philips Hue']]},
  {title: 'Home & garden', adapters: [['dyson', 'Dyson'], ['lg', 'LG'], ['geappliances', 'GE Appliances'], ['bhyve', 'B-hyve']]},
  {title: 'Climate & metering', adapters: [['matter', 'Matter'], ['thermostat', 'Thermostat'], ['watermeter', 'Water meter']]},
]

const readingNames = {
  temp: 'Temperature',
  temperatureC: 'Temperature',
  humidityPercent: 'Humidity',
  co2: 'CO₂',
  pm25: 'PM2.5',
  pm2_5: 'PM2.5',
  pm10: 'PM10',
  voc: 'VOC',
  heatSetpointC: 'Heat target',
  coolSetpointC: 'Cool target',
  totalLitres: 'Water total',
  flowLitresPerMinute: 'Water flow',
  illuminanceLux: 'Illuminance',
}
const simulators = new Map([['hue', simulateHue], ['tplink', simulateTPLink]])
const content = document.querySelector('#devices')
const status = document.querySelector('#message')
const reset = document.querySelector('#reset')
const formatter = new Intl.NumberFormat(undefined, {maximumFractionDigits: 3})
let entries = examples()

function make(tag, {className, text, ...attrs} = {}) {
  const element = document.createElement(tag)
  if (className) element.className = className
  if (text != null) element.textContent = text
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value)
  return element
}

function readingName(key) {
  return readingNames[key] ?? key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]/g, ' ')
    .replace(/^./, character => character.toUpperCase())
}

function readingText(reading) {
  if (reading.state !== 'available') return reading.state
  if (reading.kind === 'number') return formatter.format(reading.value) + (reading.unit ? ' ' + reading.unit : '')
  if (reading.kind === 'boolean') {
    if (reading.key === 'power') return reading.value ? 'On' : 'Off'
    return reading.value ? 'Yes' : 'No'
  }
  return reading.value
}

function submit(device, key, value, focusId) {
  const {provider, id, name} = device
  let message
  try {
    const command = {provider, id, key, value}
    const confirmed = simulateV2(command, entries)
    const index = entries.findIndex(entry => entry.provider === provider && mapDevice(provider, entry.row).id === id)
    const row = simulators.get(provider)(entries[index].row, command)
    entries[index] = {provider, row}
    render()
    document.getElementById(focusId)?.focus({preventScroll: true})
    message = name + ' · ' + readingName(key) + ' set to ' +
      readingText(confirmed.readings.find(reading => reading.key === key)) + '.'
  } catch {
    message = name + ' · The example could not be updated.'
  }
  status.textContent = message
}

function controls(device) {
  if (!simulators.has(device.provider)) return null
  const available = device.readings.filter(reading => reading.state === 'available')
  const power = available.find(reading => reading.key === 'power')
  const brightness = available.find(reading => reading.key === 'brightness')
  if (!power && !brightness) return null
  const key = device.provider + '-' + device.id
  const panel = make('div', {className: 'controls'})
  if (power) {
    const id = key + '-power'
    const button = make('button', {id, type: 'button', text: 'Power', 'aria-label': device.name + ' power', 'aria-pressed': power.value})
    button.addEventListener('click', () => submit(device, 'power', !power.value, id))
    panel.append(button)
  }
  if (brightness) {
    const id = key + '-brightness'
    const form = make('form', {className: 'brightness'})
    const input = make('input', {
      id, type: 'number', min: 1, max: 100, step: 1, required: '', value: brightness.value,
      'aria-label': device.name + ' brightness',
    })
    const label = make('label', {for: id, text: 'Brightness'})
    const button = make('button', {id: id + '-apply', type: 'submit', text: 'Apply', 'aria-label': 'Apply ' + device.name + ' brightness'})
    form.addEventListener('submit', event => {
      event.preventDefault()
      submit(device, 'brightness', input.valueAsNumber, button.id)
    })
    form.append(label, input, button)
    panel.append(form)
  }
  return panel
}

function card(device) {
  const titleId = device.provider + '-' + device.id + '-title'
  const section = make('section', {className: 'device', 'aria-labelledby': titleId})
  const title = make('h4', {id: titleId, text: device.name})
  const readings = make('dl', {className: 'readings'})

  for (const reading of device.readings) {
    const pair = make('div')
    const label = make('dt', {text: readingName(reading.key)})
    const value = make('dd', {text: readingText(reading), className: reading.state === 'available' ? 'value' : 'unavailable'})
    pair.append(label, value)
    readings.append(pair)
  }
  section.append(title, readings)
  const interaction = controls(device)
  if (interaction) section.append(interaction)
  return section
}

function render() {
  const {devices} = snapshotV2(entries)
  const fragment = document.createDocumentFragment()
  for (const [index, phase] of phases.entries()) {
    const id = 'phase-' + (index + 1)
    const phaseSection = make('section', {id, className: 'phase', 'aria-labelledby': id + '-title'})
    const header = make('div', {className: 'phase__header'})
    header.append(make('p', {text: 'Phase ' + (index + 1), className: 'phase__number'}))
    header.append(make('h2', {text: phase.title, id: id + '-title'}))
    const grid = make('div', {className: 'providers'})
    for (const [provider, name] of phase.adapters) {
      const providerId = 'provider-' + provider
      const column = make('section', {className: 'provider', 'aria-labelledby': providerId})
      column.append(make('h3', {text: name, id: providerId}))
      for (const device of devices.filter(device => device.provider === provider)) column.append(card(device))
      grid.append(column)
    }
    phaseSection.append(header, grid)
    fragment.append(phaseSection)
  }
  content.replaceChildren(fragment)
}

reset.addEventListener('click', () => {
  entries = examples()
  render()
  status.textContent = 'All examples reset.'
})

render()
