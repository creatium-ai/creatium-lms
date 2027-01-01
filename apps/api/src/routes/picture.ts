import sharp from 'sharp';
import {
  BADGE_PICTURE_MAX_EDGE,
  ICON_MAX_EDGE,
  PICTURE_MAX_BYTES,
  PictureBody,
  type PictureType,
} from '@open-lms/contracts';
import { checkCompanyStorage, type BrandPictureKind, type Database } from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff]);
const startsWith = (bytes: Buffer, start: Buffer) => bytes.subarray(0, start.length).equals(start);
const textAt = (bytes: Buffer, from: number) => bytes.toString('latin1', from, from + 4);

const LOOKS_LIKE: Record<PictureType, (bytes: Buffer) => boolean> = {
  'image/png': (bytes) => startsWith(bytes, PNG),
  'image/jpeg': (bytes) => startsWith(bytes, JPEG),
  'image/webp': (bytes) => textAt(bytes, 0) === 'RIFF' && textAt(bytes, 8) === 'WEBP',
};

/** Whether the bytes start as a picture of that type does. */
export const looksLike = (contentType: PictureType, bytes: Buffer): boolean =>
  LOOKS_LIKE[contentType](bytes);

const refused = (message: string) =>
  new ApiError('validation_failed', 'Some of the input is not valid', [
    { path: 'body.data', message },
  ]);

/** The picture's bytes, once they are what the caller says they are. */
export function pictureOf({ contentType, data }: PictureBody) {
  const bytes = Buffer.from(data, 'base64');
  if (bytes.length > PICTURE_MAX_BYTES) {
    throw refused('The picture is too large');
  }
  if (!looksLike(contentType, bytes)) {
    throw refused('The file is not a picture of that type');
  }
  return { contentType, bytes };
}

/** The size of a picture that can be drawn. A header alone can claim any size. */
async function sizeOf(bytes: Buffer, maxEdge: number) {
  const decoded = await sharp(bytes, { limitInputPixels: maxEdge ** 2, failOn: 'warning' })
    .raw()
    .toBuffer({ resolveWithObject: true })
    .catch(() => null);
  return decoded && Math.max(decoded.info.width, decoded.info.height) <= maxEdge
    ? decoded.info
    : null;
}

/** Anyone may be shown the picture of a badge, so it has to be one, and small. */
export async function checkBadgePicture(bytes: Buffer) {
  if (!(await sizeOf(bytes, BADGE_PICTURE_MAX_EDGE))) {
    throw refused(`Choose a readable picture at most ${BADGE_PICTURE_MAX_EDGE} pixels wide`);
  }
}

/** Decode the pixels before replacing a working icon. */
export async function checkIcon(bytes: Buffer) {
  const size = await sizeOf(bytes, ICON_MAX_EDGE);
  if (!size || size.width !== size.height) {
    throw refused(`Choose a readable square tab icon at most ${ICON_MAX_EDGE} pixels wide`);
  }
}

/** The JSON envelope includes base64 padding. The write checks the decoded size. */
export function pictureUpload(db: () => Database, kind: BrandPictureKind | 'coach') {
  return {
    body: PictureBody,
    errors: ['company_storage_limit'] as const,
    beforeBody: ({ organisationId }: Principal) =>
      checkCompanyStorage(db(), organisationId, 1, kind),
  };
}
