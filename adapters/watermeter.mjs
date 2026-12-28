export const provider = 'watermeter';

export const examples = [
  { id: 'garden1', name: 'Garden meter', totalLitres: 432.5, flowLitresPerMinute: 0, confidence: 0.95 },
  { id: 'shed2', name: 'Shed meter', totalLitres: 38, flowLitresPerMinute: 1.2, confidence: 0.6 },
];

export function read(row) {
  const trusted = Number.isFinite(row.confidence) && row.confidence >= 0.8 && row.confidence <= 1;
  function sample(key, unit) {
    const reading = { key, kind: 'number', unit };
    if (row.online === false) return { ...reading, state: 'offline' };
    if (row.stale === true) return { ...reading, state: 'stale' };
    const value = row[key];
    if (!trusted || !Number.isFinite(value) || value < 0) return { ...reading, state: 'unknown' };
    return { ...reading, state: 'available', value };
  }

  const readings = [sample('totalLitres', 'L'), sample('flowLitresPerMinute', 'L/min')];
  return { id: row.id, name: row.name, readings };
}
