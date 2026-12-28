export const provider = 'geappliances';

export const examples = [
  {
    id: 'ge-demo-fridge', name: 'Pantry refrigerator', kind: 'refrigerator', online: true,
    refrigerator: {
      doorOpen: false, doors: { fridge: 'closed', freezer: 'closed' },
      fridgeTempF: 39, fridgeSetpointF: 37, freezerTempF: 2, freezerSetpointF: 0,
      waterFilter: { status: 'good', percentRemaining: 70 },
    },
  },
  {
    id: 'ge-demo-range', name: 'Kitchen range', kind: 'range', online: true,
    oven: {
      cooktopOn: false, cavities: [
        { position: 'upper', cooking: true, mode: 'bake', displayTempF: 280, setTempF: 375, timeRemainingMin: 22 },
        { position: 'lower', cooking: false, doorOpen: false },
      ],
    },
  },
  {
    id: 'ge-demo-dishwasher', name: 'Kitchen dishwasher', kind: 'dishwasher', online: true,
    dishwasher: { state: 'running', phase: 'washing', cycle: 'normal', timeRemainingMin: 38, doorOpen: false },
  },
  {
    id: 'ge-demo-cooktop', name: 'Island cooktop', kind: 'cooktop', online: true,
    oven: { cooktopOn: false, cavities: [] },
  },
];

const fahrenheit = value => Number.isFinite(value) && value >= -459.67 ? value : undefined;
const doorOpen = value => value === 'open' ? true : value === 'closed' ? false : undefined;
const nonnegative = value => Number.isFinite(value) && value >= 0 ? value : undefined;

export function read(row) {
  const id = row.id;
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,48}$/.test(id)) {
    throw new TypeError('GE Appliances row requires a stable adapter ID');
  }
  const name = typeof row.name === 'string' && row.name.length <= 60 && row.name.trim() && !/[\p{Cc}\p{Cf}|]/u.test(row.name)
    ? row.name : 'GE appliance';
  const blocked = row.online === false ? 'offline' : row.stale === true ? 'stale' : undefined;
  const readings = [];

  function add(key, kind, value, unit, supported = true) {
    const valid = kind === 'number' ? Number.isFinite(value) : kind === 'boolean' ? typeof value === 'boolean'
      : typeof value === 'string' && value.length <= 60 && !!value.trim() && !/[\p{Cc}\p{Cf}|]/u.test(value);
    const state = blocked ?? (!supported ? 'unsupported' : valid ? 'available' : 'unknown');
    readings.push(state === 'available'
      ? { key, kind, state, value, ...(unit && { unit }) }
      : { key, kind, state });
  }

  if (row.kind === 'refrigerator') {
    const fridge = row.refrigerator ?? {};
    add('door-open', 'boolean', fridge.doorOpen);
    for (const [label, field] of [
      ['fridge', 'fridge'], ['freezer', 'freezer'], ['drawer', 'drawer'],
      ['fridge-right', 'fridgeRight'], ['fridge-left', 'fridgeLeft'],
    ]) {
      add(`${label}-door-open`, 'boolean', doorOpen(fridge.doors?.[field]));
    }
    add('fridge-temperature', 'number', fahrenheit(fridge.fridgeTempF), '°F');
    add('freezer-temperature', 'number', fahrenheit(fridge.freezerTempF), '°F');
    add('fridge-target', 'number', fahrenheit(fridge.fridgeSetpointF), '°F');
    add('freezer-target', 'number', fahrenheit(fridge.freezerSetpointF), '°F');
    add('filter-status', 'text', fridge.waterFilter?.status);
    const filter = nonnegative(fridge.waterFilter?.percentRemaining);
    add('filter-life', 'number', filter <= 100 ? filter : undefined, '%');
    add('ice-bucket-full', 'boolean', fridge.ice?.freezerBucketFull);
  } else if (row.kind === 'dishwasher') {
    const washer = row.dishwasher ?? {};
    const active = washer.state === 'running' || washer.state === 'paused';
    add('operation', 'text', washer.state);
    add('cycle', 'text', active ? washer.cycle : undefined);
    add('phase', 'text', washer.state === 'running' ? washer.phase : undefined);
    add('cycle-remaining', 'number', active ? nonnegative(washer.timeRemainingMin) : undefined, 'min');
    add('door-open', 'boolean', washer.doorOpen);
    add('leak-detected', 'boolean', washer.leakDetected);
    add('rinse-aid-low', 'boolean', washer.addRinseAid);
    add('filter-needs-cleaning', 'boolean', washer.cleanFilter);
  } else if (['oven', 'range', 'cooktop'].includes(row.kind)) {
    const oven = row.oven ?? {};
    if (row.kind !== 'oven' || oven.cooktopReported === true || typeof oven.cooktopOn === 'boolean') {
      add('cooktop-on', 'boolean', oven.cooktopOn);
    }
    if (row.kind !== 'cooktop') {
      const cavities = Array.isArray(oven.cavities) ? oven.cavities : [];
      const positions = ['single', 'upper', 'lower'].filter(
        position => cavities.some(cavity => cavity?.position === position),
      );
      for (const position of positions.length ? positions : ['single']) {
        const matches = cavities.filter(cavity => cavity?.position === position);
        const cavity = matches.length === 1 ? matches[0] : {};
        add(`${position}-cooking`, 'boolean', cavity.cooking);
        add(`${position}-mode`, 'text', cavity.mode);
        add(`${position}-door-open`, 'boolean', cavity.doorOpen);
        add(`${position}-temperature`, 'number', fahrenheit(cavity.displayTempF), '°F');
        add(`${position}-target`, 'number', fahrenheit(cavity.setTempF), '°F');
        add(`${position}-cycle-remaining`, 'number', cavity.cooking === true
          ? nonnegative(cavity.timeRemainingMin) : undefined, 'min');
      }
    }
  } else {
    add('operation', 'text', undefined, undefined, row.kind === undefined);
  }

  return { id, name, readings };
}
