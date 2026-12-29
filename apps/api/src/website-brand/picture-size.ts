import { type PictureType } from '@open-lms/contracts';

export interface Measured {
  contentType: PictureType;
  width: number;
  height: number;
  /** Drawn in few colors or with see-through parts: a graphic or a cut-out, hardly ever a photo. */
  isGraphic: boolean;
}

type Size = [width: number, height: number];

const PNG = '89504e470d0a1a0a';
/** The marks of a JPEG that say how large it is. */
const JPEG_FRAMES = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb]);

/** From block to block, each with its own length, to the one with the size. */
function jpegSize(bytes: Buffer): Size | undefined {
  let at = 2;
  while (at + 9 < bytes.length && bytes[at] === 0xff) {
    if (JPEG_FRAMES.has(bytes[at + 1])) {
      return [bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)];
    }
    at += 2 + Math.max(2, bytes.readUInt16BE(at + 2));
  }
  return undefined;
}

function webpSize(bytes: Buffer): Size | undefined {
  const kind = bytes.toString('latin1', 12, 16);
  if (kind === 'VP8X') {
    return [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
  }
  if (kind === 'VP8L') {
    const bits = bytes.readUInt32LE(21);
    return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
  }
  return kind === 'VP8 '
    ? [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff]
    : undefined;
}

function typeOf(bytes: Buffer): PictureType | undefined {
  if (bytes.toString('hex', 0, 8) === PNG) {
    return 'image/png';
  }
  if (bytes.toString('hex', 0, 3) === 'ffd8ff') {
    return 'image/jpeg';
  }
  const isWebp = bytes.toString('latin1', 0, 4) + bytes.toString('latin1', 8, 12) === 'RIFFWEBP';
  return isWebp ? 'image/webp' : undefined;
}

const SIZE: Record<PictureType, (bytes: Buffer) => Size | undefined> = {
  'image/png': (bytes) => [bytes.readUInt32BE(16), bytes.readUInt32BE(20)],
  'image/jpeg': jpegSize,
  'image/webp': webpSize,
};

/** Only gray and full color without see-through parts. */
const PNG_PHOTOS = new Set([0, 2]);
const WEBP_CLEAR = 0x10;

const IS_GRAPHIC: Record<PictureType, (bytes: Buffer) => boolean> = {
  'image/png': (bytes) => !PNG_PHOTOS.has(bytes[25]),
  'image/jpeg': () => false,
  'image/webp': (bytes) =>
    bytes.toString('latin1', 12, 16) === 'VP8X' && (bytes[20] & WEBP_CLEAR) > 0,
};

/** Under this no picture has said yet how large it is. */
const LEAST_BYTES = 30;

/** What a picture is and how large, from its first bytes, whatever its name says. */
export function measured(bytes: Buffer): Measured | undefined {
  const contentType = bytes.length >= LEAST_BYTES ? typeOf(bytes) : undefined;
  const size = contentType && SIZE[contentType](bytes);
  return (
    size && {
      contentType,
      width: size[0],
      height: size[1],
      isGraphic: IS_GRAPHIC[contentType](bytes),
    }
  );
}
