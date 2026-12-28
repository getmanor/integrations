export const provider = 'lg';

export const examples = [
  {
    deviceId: 'lg-demo-washer', deviceName: 'Utility washer', kind: 'washer',
    currentState: 'START', isPoweredOn: true, remainingTime: '1:12',
  },
  {
    id: 'lg-demo-dryer', deviceName: 'Utility dryer', kind: 'dryer', currentState: 'PAUSE',
    rawState: { timer: { remainHour: 0, remainMinute: 24 } },
  },
  {
    id: 'lg-demo-combo', deviceName: 'Guest laundry', kind: 'combo', location: 'MAIN',
    rawState: [{ location: { locationName: 'MAIN' }, runState: { currentState: 'POWER_OFF' } }],
  },
];

const offStates = new Set(['POWER_OFF', 'OFF']);
const poweredStates = new Set([
  'POWER_ON', 'START', 'STOP', 'PAUSE', 'RUNNING', 'WASHING', 'DRYING',
  'RINSING', 'SPINNING', 'DRAINING', 'COMPLETE', 'END',
]);
const cycleStates = new Set([
  'START', 'RUNNING', 'WASHING', 'DRYING', 'RINSING', 'SPINNING', 'DRAINING', 'PAUSE',
]);

function remainingMinutes(label, timer) {
  if (typeof label === 'string' && /^\d{1,3}$/.test(label)) return Number(label);
  const split = typeof label === 'string' && /^(\d{1,2}):([0-5]\d)$/.exec(label);
  if (split) return Number(split[1]) * 60 + Number(split[2]);
  const { remainHour, remainMinute } = timer ?? {};
  if (Number.isInteger(remainHour) && remainHour >= 0 && remainHour <= 99
    && Number.isInteger(remainMinute) && remainMinute >= 0 && remainMinute < 60) {
    return remainHour * 60 + remainMinute;
  }
}

export function read(row) {
  const id = row.id ?? row.deviceId;
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,48}$/.test(id)) {
    throw new TypeError('LG row requires a stable adapter ID');
  }
  const label = row.name ?? row.deviceName;
  const name = typeof label === 'string' && label.length <= 60 && label.trim() && !/[\p{Cc}\p{Cf}|]/u.test(label)
    ? label : 'LG laundry appliance';
  const raw = row.rawState;
  const selected = Array.isArray(raw)
    ? raw.find(entry => entry?.location?.locationName === (row.location ?? 'MAIN'))
      ?? (raw.length === 1 && !raw[0]?.location?.locationName ? raw[0] : undefined)
    : raw;
  const kind = row.kind ?? row.deviceType;
  const supported = ['washer', 'dryer', 'combo'].includes(kind);
  const state = row.currentState ?? selected?.runState?.currentState;
  const operation = typeof state === 'string' && /^[A-Z][A-Z0-9_]{0,39}$/.test(state)
    && state !== 'UNKNOWN' && state !== 'ERROR' ? state : undefined;
  const power = offStates.has(operation) ? false : poweredStates.has(operation) ? true : undefined;
  const minutes = cycleStates.has(operation) ? remainingMinutes(row.remainingTime, selected?.timer) : undefined;
  const blocked = row.online === false || selected?.online === false || raw?.online === false ? 'offline'
    : row.stale === true ? 'stale' : !supported ? 'unsupported' : undefined;

  function reading(key, kind, value, unit) {
    if (blocked || value === undefined) return { key, kind, state: blocked ?? 'unknown' };
    return { key, kind, state: 'available', value, ...(unit && { unit }) };
  }

  return {
    id, name,
    readings: [
      reading('operation', 'text', operation),
      reading('power', 'boolean', power),
      reading('cycle-remaining', 'number', minutes, 'min'),
    ],
  };
}
