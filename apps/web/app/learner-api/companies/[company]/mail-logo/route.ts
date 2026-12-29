import sharp from 'sharp';
import { readCompanyPicture } from '../../../../_api/company';
import { learnerPicture } from '../../../learner-route';

const MAX_PIXELS = 16_000_000;
const PNG = 'image/png';

async function pngOf(data: string): Promise<string> {
  const picture = sharp(Buffer.from(data, 'base64'), { limitInputPixels: MAX_PIXELS });
  return (await picture.png().toBuffer()).toString('base64');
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
      const data = await pngOf(result.data.data);
      return { ok: true, data: { ...result.data, contentType: PNG, data } };
    } catch {
      // Many programs still show the picture as it was uploaded.
      return result;
    }
  },
  { anySite: true },
);
