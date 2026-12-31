// Enough looks to tell two exports of one film apart, and few enough to take no time.
const LOOKS = 16;
const LOOK_BYTES = 4096;
const FNV_START = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** Where to look: evenly over the file, with its first and its last bytes. */
function looksAt(size: number): number[] {
  const last = Math.max(0, size - LOOK_BYTES);
  const places = Array.from({ length: LOOKS }, (_, index) =>
    Math.floor((last * index) / (LOOKS - 1)),
  );
  return [...new Set(places)];
}

/**
 * A short print of a few pieces of a file, to tell it from another with the same name, size and
 * date. Not made with the browser's own hashes, which an LMS without https does not get. Empty
 * when the file cannot be read.
 */
export async function fingerprintOf(file: File): Promise<string> {
  try {
    const pieces = await Promise.all(
      looksAt(file.size).map((at) => file.slice(at, at + LOOK_BYTES).arrayBuffer()),
    );
    let print = FNV_START;
    for (const byte of pieces.flatMap((piece) => [...new Uint8Array(piece)])) {
      print = Math.imul(print ^ byte, FNV_PRIME);
    }
    return (print >>> 0).toString(36);
  } catch {
    return '';
  }
}
