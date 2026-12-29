export const provider = 'camera';

export const examples = [
  { id: 'camera-a', name: 'Porch', online: true, streamAvailable: true, recording: true,
    personDetected: false, motionDetected: true, framesPerSecond: 24 },
  { id: 'camera-b', name: 'Garden', online: false, streamAvailable: true, recording: true,
    personDetected: true, motionDetected: true, framesPerSecond: 15 },
];

export function read(row) {
  function sample(key, unit) {
    const reading = unit ? { key, kind: 'number', unit } : { key, kind: 'boolean' };
    if (row.online === false) return { ...reading, state: 'offline' };
    if (row.stale === true) return { ...reading, state: 'stale' };
    const value = row[key];
    const valid = unit ? Number.isFinite(value) && value >= 0 : typeof value === 'boolean';
    return valid ? { ...reading, state: 'available', value } : { ...reading, state: 'unknown' };
  }

  const readings = [
    sample('streamAvailable'),
    sample('recording'),
    sample('personDetected'),
    sample('motionDetected'),
    sample('framesPerSecond', 'fps'),
  ];
  return { id: row.id, name: row.name, readings };
}
