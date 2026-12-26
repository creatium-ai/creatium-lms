import type { VideoUpload } from '@open-lms/contracts';

export const partBytes = (upload: VideoUpload, partNumber: number): number =>
  Math.min(upload.partSize, upload.byteSize - (partNumber - 1) * upload.partSize);

export function pieceOf(file: Blob, upload: VideoUpload, partNumber: number): Blob {
  const start = (partNumber - 1) * upload.partSize;
  return file.slice(start, start + partBytes(upload, partNumber));
}

export function missingParts({ partCount, receivedParts }: VideoUpload): number[] {
  const there = new Set(receivedParts);
  return Array.from({ length: partCount }, (_, index) => index + 1).filter((n) => !there.has(n));
}
