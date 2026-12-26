const sum = (all: readonly number[]): number => all.reduce((total, one) => total + one, 0);

/**
 * The bytes of the JSON of a value, without making it. A part that is in the value more than once
 * is looked at once, and counted each time.
 */
export function jsonBytes(value: unknown, known = new Map<object, number>()): number {
  if (typeof value !== 'object' || value === null) {
    return Buffer.byteLength(JSON.stringify(value));
  }
  const before = known.get(value);
  if (before !== undefined) {
    return before;
  }
  const parts = Array.isArray(value)
    ? value.map((one) => jsonBytes(one, known))
    : Object.entries(value)
        .filter(([, one]) => one !== undefined)
        .map(([name, one]) => jsonBytes(name) + 1 + jsonBytes(one, known));
  const commas = Math.max(parts.length - 1, 0);
  const bytes = 2 + commas + sum(parts);
  known.set(value, bytes);
  return bytes;
}
