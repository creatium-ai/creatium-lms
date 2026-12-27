const PNG_START = 0x89504e47;
const PNG_SIZE = { width: 16, height: 20, end: 24 } as const;
const JPEG_START = 0xffd8;
const JPEG_SIZE = { height: 5, width: 7, end: 9 } as const;
/** In the range of the markers that give a JPEG's size, but these three do not. */
const NOT_A_SIZE = new Set([0xffc4, 0xffc8, 0xffcc]);

const givesSize = (marker: number): boolean =>
  marker >= 0xffc0 && marker <= 0xffcf && !NOT_A_SIZE.has(marker);

function pixelsOfPng(file: DataView): number {
  const isCut = file.byteLength < PNG_SIZE.end;
  return isCut ? 0 : file.getUint32(PNG_SIZE.width) * file.getUint32(PNG_SIZE.height);
}

/** A JPEG is a row of parts, each with its length. The size is in one of the first. */
function pixelsOfJpeg(file: DataView): number {
  let at = 2;
  while (at + JPEG_SIZE.end <= file.byteLength) {
    if (givesSize(file.getUint16(at))) {
      return file.getUint16(at + JPEG_SIZE.width) * file.getUint16(at + JPEG_SIZE.height);
    }
    at += 2 + file.getUint16(at + 2);
  }
  return 0;
}

/**
 * How many pixels a PNG or JPEG says it has, read from the start of the file: a browser gives no
 * size for a picture it cannot open. 0 for any other file.
 */
export function pixelsOf(file: DataView): number {
  if (file.byteLength < 4) {
    return 0;
  }
  if (file.getUint32(0) === PNG_START) {
    return pixelsOfPng(file);
  }
  return file.getUint16(0) === JPEG_START ? pixelsOfJpeg(file) : 0;
}
