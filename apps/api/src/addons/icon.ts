import { ICON_MAX_EDGE } from '@open-lms/contracts';
import sharp from 'sharp';
import { looksLike } from '../routes/picture.js';

const START = 'data:image/png;base64,';
/** Twice what the page shows, for a sharp screen. */
const EDGE = 64;

/** Anything else than a square picture of a usable size gives nothing. */
async function drawnAnew(bytes: Buffer): Promise<Buffer | undefined> {
  const picture = sharp(bytes, { limitInputPixels: ICON_MAX_EDGE ** 2, failOn: 'warning' });
  const { width, height } = await picture.metadata();
  return width === height ? picture.resize(EDGE, EDGE).png().toBuffer() : undefined;
}

/**
 * The icon in the file of an add-on, drawn anew: only its pixels are kept, and nothing else its
 * maker put in the picture. Nothing when it is not a square PNG we can read.
 */
export async function addonIcon(given: string): Promise<string | undefined> {
  const bytes = Buffer.from(given.slice(START.length), 'base64');
  const made = looksLike('image/png', bytes)
    ? await drawnAnew(bytes).catch(() => undefined)
    : undefined;
  return made && `${START}${made.toString('base64')}`;
}
