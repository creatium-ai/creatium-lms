import { type FileHandle, open } from 'node:fs/promises';
import { type Readable } from 'node:stream';
import { finished } from 'node:stream/promises';
import { type LessonFileType } from '@open-lms/contracts';
import { type ProbedVideo } from '@open-lms/db';
import { lessonFileTypeOf } from '../lesson-files/type-of.js';
import { unsupportedFile } from '../lesson-files/upload.js';
import { PackageRefused } from '../scorm/package/problems.js';
import { type PackageFile } from '../scorm/package/zip.js';
import { type ByteSource, probeVideo, Refused } from '../videos/probe/index.js';
import { type CheckedFile } from './check-file.js';
import { refusedFile, withPackage } from './refused.js';

/** What is wrong with a video or document, in the words of an upload, and which file it is. */
export const fileProblem = (err: unknown, name: string): unknown =>
  err instanceof Refused || err instanceof PackageRefused ? refusedFile(err.message, name) : err;

/** What a video is, read from its bytes. */
export async function videoIn(source: ByteSource, name: string): Promise<ProbedVideo> {
  try {
    return await probeVideo(source);
  } catch (err) {
    throw fileProblem(err, name);
  }
}

/** The rule of an upload: told from the bytes alone. */
export async function lessonFileIn(source: ByteSource, name: string): Promise<LessonFileType> {
  const type = await lessonFileTypeOf(source);
  if (!type) {
    throw refusedFile(unsupportedFile().message, name);
  }
  return type;
}

/** Reads a file to its end and keeps none of it: only so is its checksum compared. */
const readThrough = (body: Readable): Promise<void> => finished(body.resume());

/** A file that lies in the zip as it is, so that any part of it can be read by itself. */
const partsOf = (zip: FileHandle, { size, dataStart }: PackageFile): ByteSource => ({
  size,
  async read(start, length) {
    const { buffer, bytesRead } = await zip.read(
      Buffer.alloc(length),
      0,
      length,
      dataStart + start,
    );
    return buffer.subarray(0, bytesRead);
  },
});

interface ToLookAt {
  name: string;
  look: (source: ByteSource, name: string) => Promise<unknown>;
}

/** Whether what the file is could be read too. One that is packed cannot be read in parts. */
async function lookAt(
  zip: FileHandle,
  { files }: CheckedFile,
  { name, look }: ToLookAt,
): Promise<boolean> {
  try {
    await readThrough(files.open(name));
  } catch (err) {
    throw fileProblem(err, name);
  }
  const entry = files.entry(name);
  if (!entry.deflated) {
    await look(partsOf(zip, entry), name);
  }
  return !entry.deflated;
}

/**
 * Looks at the uploads in a course file as an import does once it has stored them, and stores
 * nothing. False when there are videos or documents that only the import can look into.
 */
export async function lookAtUploads(path: string, checked: CheckedFile): Promise<boolean> {
  for (const one of checked.packages) {
    await withPackage(one, async () => {
      for (const file of one.listing.files) {
        await readThrough(one.listing.open(file));
      }
    });
  }
  const all: ToLookAt[] = [
    ...checked.videos.map(({ content }) => ({ name: content.file, look: videoIn })),
    ...checked.lessonFiles.map(({ content }) => ({ name: content.file, look: lessonFileIn })),
  ];
  const zip = await open(path, 'r');
  try {
    let isWhole = true;
    for (const one of all) {
      isWhole = (await lookAt(zip, checked, one)) && isWhole;
    }
    return isWhole;
  } finally {
    await zip.close();
  }
}
