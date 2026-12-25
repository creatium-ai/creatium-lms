/** A browser holds all of a picture at once to make it smaller, and gives up on one with too many. */
const MANY_PIXELS = 50_000_000;
/** The person waits for the answer, so a file that never loads is given up on. */
export const WAIT_MS = 5000;

export type WhyNot = 'tooLarge' | 'unreadable';

function load(address: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    setTimeout(() => reject(new Error('never loaded')), WAIT_MS);
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('not a picture'));
    image.src = address;
  });
}

/** Counted from the size the file gives, which is there even when the picture cannot be opened. */
async function pixelsOf(file: File): Promise<number> {
  const address = URL.createObjectURL(file);
  try {
    const { naturalWidth, naturalHeight } = await load(address);
    return naturalWidth * naturalHeight;
  } finally {
    URL.revokeObjectURL(address);
  }
}

/** Why a chosen file could not be made into a picture to send. */
export async function whyNot(file: File): Promise<WhyNot> {
  const pixels = await pixelsOf(file).catch(() => 0);
  return pixels > MANY_PIXELS ? 'tooLarge' : 'unreadable';
}
