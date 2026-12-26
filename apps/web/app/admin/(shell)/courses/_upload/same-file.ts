import type { VideoUpload } from '@open-lms/contracts';
import { fingerprintOf } from './fingerprint';

// A browser cannot keep a chosen file for the next visit, only a note of it: when it last changed,
// and a print of what is in it. Older notes have no print.
const keyOf = (uploadId: string): string => `lms.video-upload.${uploadId}`;

/** Storage can be full or turned off; an upload works without the note. */
function quietly<T>(run: () => T): T | null {
  try {
    return run();
  } catch {
    return null;
  }
}

async function noteOf(file: File): Promise<string> {
  const print = await fingerprintOf(file);
  return print === '' ? String(file.lastModified) : `${file.lastModified}:${print}`;
}

export async function remember(uploadId: string, file: File): Promise<void> {
  const note = await noteOf(file);
  quietly(() => window.localStorage.setItem(keyOf(uploadId), note));
}

export const forget = (uploadId: string): void => {
  quietly(() => window.localStorage.removeItem(keyOf(uploadId)));
};

const notedOf = ({ uploadId }: VideoUpload): string | null =>
  quietly(() => window.localStorage.getItem(keyOf(uploadId)));

const looksAlike = (file: File, { fileName, byteSize }: VideoUpload): boolean =>
  fileName === file.name.trim() && byteSize === file.size;

/**
 * Whether this can be the file of an upload that a person chose to go on with. For what is not
 * noted, as in another browser, their word is taken.
 */
export async function canBeFileOf(file: File, upload: VideoUpload): Promise<boolean> {
  if (!looksAlike(file, upload)) {
    return false;
  }
  const [date, print] = notedOf(upload)?.split(':') ?? [];
  const [itsDate, itsPrint] = (await noteOf(file)).split(':');
  const isSameDate = date === undefined || date === itsDate;
  return isSameDate && (print === undefined || itsPrint === undefined || print === itsPrint);
}

/**
 * The open upload this file belongs to, to go on with unasked. Only one that this browser noted
 * the print of: two files can share a name, a size and a date, and parts of both would make a
 * broken video.
 */
export async function uploadOf(
  file: File,
  open: readonly VideoUpload[],
): Promise<VideoUpload | null> {
  const alike = open.filter((upload) => looksAlike(file, upload));
  const note = alike.length > 0 ? await noteOf(file) : '';
  return (note.includes(':') && alike.find((upload) => notedOf(upload) === note)) || null;
}
