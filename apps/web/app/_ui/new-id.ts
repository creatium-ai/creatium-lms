/** By the place of a byte: the bits of it that say the version (4) and the variant of an id. */
const MARKS: Readonly<Record<number, { keep: number; set: number }>> = {
  6: { keep: 0x0f, set: 0x40 },
  8: { keep: 0x3f, set: 0x80 },
};
const UNMARKED = { keep: 0xff, set: 0 };

/** A random v4 id. Unlike `crypto.randomUUID`, this is there over plain http too. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const hex = Array.from(bytes, (byte, at) => {
    const { keep, set } = MARKS[at] ?? UNMARKED;
    return ((byte & keep) | set).toString(16).padStart(2, '0');
  }).join('');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
}
