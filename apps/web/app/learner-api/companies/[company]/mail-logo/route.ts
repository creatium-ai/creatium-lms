import sharp from 'sharp';
import { readCompanyPicture } from '../../../../_api/company';
import { learnerPicture } from '../../../learner-route';

// The Brand page keeps a logo at most this large.
const MAX_PIXELS = 640 * 640;
const MAX_KEPT = 50;
const PNG = 'image/png';
/** The PNG of each logo by its version, the oldest first. */
const kept = new Map<string, Promise<string>>();

async function convert(data: string): Promise<string> {
  const picture = sharp(Buffer.from(data, 'base64'), { limitInputPixels: MAX_PIXELS });
  return (await picture.png().toBuffer()).toString('base64');
}

function pngOf(version: string, data: string): Promise<string> {
  const ready = kept.get(version);
  if (ready) {
    return ready;
  }
  const png = convert(data);
  kept.set(version, png);
  png.catch(() => kept.delete(version));
  const [oldest] = kept.keys();
  if (kept.size > MAX_KEPT && oldest) {
    kept.delete(oldest);
  }
  return png;
}

/**
 * A company's logo for its emails. Gmail on the web showed the clear parts of a WebP logo black,
 * which hides a dark logo. Mail programs have long kept those of a PNG clear.
 */
export const GET = learnerPicture<{ company: string }>(
  async ({ company }) => {
    const result = await readCompanyPicture(company, 'logo');
    if (!result.ok || result.data.contentType !== 'image/webp') {
      return result;
    }
    try {
      const data = await pngOf(result.data.version, result.data.data);
      return { ok: true, data: { ...result.data, contentType: PNG, data } };
    } catch {
      // Many programs still show the picture as it was uploaded.
      return result;
    }
  },
  { anySite: true },
);
