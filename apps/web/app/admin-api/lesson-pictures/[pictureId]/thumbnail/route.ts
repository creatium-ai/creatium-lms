import sharp from 'sharp';
import { readLessonPicture } from '../../../../_api/lesson-pages';
import { adminPicture } from '../../../admin-route';

const MAX_PIXELS = 16_000_000;

/** The same private read as the editor, with only a small preview sent to the browser. */
export const GET = adminPicture<{ pictureId: string }>(async ({ pictureId }) => {
  const result = await readLessonPicture(pictureId);
  if (!result.ok) {
    return result;
  }
  try {
    const bytes = await sharp(Buffer.from(result.data.data, 'base64'), {
      limitInputPixels: MAX_PIXELS,
    })
      .autoOrient()
      .resize(320, 180, { fit: 'cover', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
    return {
      ok: true,
      data: {
        version: result.data.version,
        contentType: 'image/webp',
        data: bytes.toString('base64'),
      },
    };
  } catch {
    // A damaged or oversized picture leaves the type icon in place.
    return { ok: false, failure: { code: 'not_found', status: 404, requestId: null } };
  }
});
