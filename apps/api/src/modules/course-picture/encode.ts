import { PICTURE_MAX_BYTES } from '@open-lms/contracts';
import { type NewCoursePicture } from '@open-lms/db';
import sharp from 'sharp';

// The steps a picture an author uploads is made smaller by, in the browser.
const TRIES = [
  { width: 1400, quality: 85 },
  { width: 1000, quality: 75 },
  { width: 800, quality: 60 },
];
const FORMATS: ReadonlySet<string | undefined> = new Set(['webp', 'png', 'jpeg']);
const MOST_PIXELS = 4096 * 4096;

/**
 * The picture drawn anew as WebP, small enough to store and with nothing in it but the picture.
 * Throws when the bytes are not a whole picture.
 */
export async function drawnAnew(bytes: Buffer): Promise<NewCoursePicture> {
  const open = () => sharp(bytes, { limitInputPixels: MOST_PIXELS, failOn: 'warning' });
  const { format } = await open().metadata();
  if (!FORMATS.has(format)) {
    throw new Error('the answer is not a picture');
  }
  for (const { width, quality } of TRIES) {
    const drawn = await open()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality })
      .toBuffer();
    if (drawn.length <= PICTURE_MAX_BYTES) {
      return { contentType: 'image/webp', bytes: drawn };
    }
  }
  throw new Error('the picture is too large');
}
