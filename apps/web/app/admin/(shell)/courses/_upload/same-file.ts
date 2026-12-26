import type { VideoUpload } from '@open-lms/contracts';

// A browser cannot keep a chosen file for the next visit, only a note of when it last changed.
const keyOf = (uploadId: string): string => `lms.video-upload.${uploadId}`;

/** Storage can be full or turned off; an upload works without the note. */
function quietly<T>(run: () => T): T | null {
  try {
    return run();
  } catch {
    return null;
  }
}

export const remember = (uploadId: string, file: File): void => {
  quietly(() => window.localStorage.setItem(keyOf(uploadId), String(file.lastModified)));
};

export const forget = (uploadId: string): void => {
  quietly(() => window.localStorage.removeItem(keyOf(uploadId)));
};

const notedOf = ({ uploadId }: VideoUpload): string | null =>
  quietly(() => window.localStorage.getItem(keyOf(uploadId)));

const looksAlike = (file: File, { fileName, byteSize }: VideoUpload): boolean =>
  fileName === file.name.trim() && byteSize === file.size;

/**
 * Whether this can be the file of an upload that a person chose to go on with. Without a note of
 * its date, as in another browser, their word is taken for it.
 */
export function canBeFileOf(file: File, upload: VideoUpload): boolean {
  const noted = notedOf(upload);
  return looksAlike(file, upload) && (noted === null || noted === String(file.lastModified));
}

/**
 * The open upload this file belongs to, to go on with unasked. Only one that this browser noted
 * the date of: two files can share a name and a size, and parts of both would make a broken video.
 */
export const uploadOf = (file: File, open: readonly VideoUpload[]): VideoUpload | null =>
  open.find(
    (upload) => looksAlike(file, upload) && notedOf(upload) === String(file.lastModified),
  ) ?? null;
