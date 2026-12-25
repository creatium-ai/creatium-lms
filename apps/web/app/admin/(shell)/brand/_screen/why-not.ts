import { pixelsOf } from './picture-pixels';

/** A browser holds all of a picture at once to make it smaller, and gives up on one with too many. */
const MANY_PIXELS = 50_000_000;
/** Enough to get past what a camera writes before the size. */
const HEAD_BYTES = 1024 * 1024;

export type WhyNot = 'tooLarge' | 'unreadable';

/** Why a chosen file could not be made into a picture to send. */
export async function whyNot(file: File): Promise<WhyNot> {
  try {
    const head = await file.slice(0, HEAD_BYTES).arrayBuffer();
    return pixelsOf(new DataView(head)) > MANY_PIXELS ? 'tooLarge' : 'unreadable';
  } catch {
    // Moved or deleted since it was chosen.
    return 'unreadable';
  }
}
