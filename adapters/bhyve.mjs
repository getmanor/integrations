export const provider = 'bhyve';

export const examples = [
  {
    id: 'bhyve-demo-garden', name: 'Garden irrigation', online: true,
    status: {
      run_mode: 'auto',
      watering_status: { status: 'watering_in_progress', current_station: 2, current_time_remaining_sec: 85 },
    },
    zones: [{ station: 1, name: 'Flowers' }, { station: 2, name: 'Herbs' }],
  },
  {
    id: 'bhyve-demo-orchard', name: 'Orchard irrigation', online: true,
    status: { watering_status: { status: 'watering_complete' }, rain_delay: { delay: 12 } },
    zones: [{ station: 1, name: 'Saplings' }],
  },
];

const positiveInteger = value => Number.isSafeInteger(value) && value > 0;
const stopped = new Set(['idle', 'watering_complete', 'watering_stopped']);

export function read(row) {
  const id = row.id;
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,48}$/.test(id)) {
    throw new TypeError('B-hyve row requires a stable adapter ID');
  }
  const name = typeof row.name === 'string' && row.name.length <= 60 && row.name.trim() && !/[\p{Cc}\p{Cf}|]/u.test(row.name)
    ? row.name : 'B-hyve irrigation';
  const blocked = row.online === false ? 'offline' : row.stale === true ? 'stale' : undefined;
  const watering = row.status?.watering_status;
  const active = watering?.status === 'watering_in_progress';
  const idle = stopped.has(watering?.status);
  const station = active && positiveInteger(watering.current_station) ? watering.current_station : undefined;
  const seconds = watering?.current_time_remaining_sec;
  const delay = row.status?.rain_delay?.delay;
  const zones = Array.isArray(row.zones) ? row.zones : [];
  const stations = [...new Set(zones.map(zone => zone?.station).filter(positiveInteger))]
    .sort((a, b) => a - b).slice(0, 27);

  function reading(key, kind, value, unit) {
    if (blocked || value === undefined) return { key, kind, state: blocked ?? 'unknown' };
    return { key, kind, state: 'available', value, ...(unit && { unit }) };
  }

  const mode = row.status?.run_mode;
  return {
    id, name,
    readings: [
      reading('run-mode', 'text', typeof mode === 'string' && /^[a-zA-Z0-9_-]{1,40}$/.test(mode) ? mode : undefined),
      reading('watering', 'boolean', active ? true : idle ? false : undefined),
      reading('active-station', 'number', station),
      reading('station-remaining', 'number', station && Number.isSafeInteger(seconds) && seconds >= 0
        ? seconds : undefined, 's'),
      reading('reported-rain-delay', 'number', Number.isFinite(delay) && delay >= 0 ? delay : undefined, 'h'),
      ...stations.map(number => reading(`station-${number}-watering`, 'boolean',
        idle ? false : station === undefined ? undefined : station === number)),
    ],
  };
}
