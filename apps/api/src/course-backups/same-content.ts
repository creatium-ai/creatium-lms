import { createHash, type Hash } from 'node:crypto';
import { type CourseContents } from '@open-lms/db';
import { COURSE_JSON } from '../course-file/format.js';
import { type ZipEntry } from '../course-file/zip-writer.js';

/** What a lesson opens in an outside tool is sealed anew for each file, so it never looks the same. */
function withoutSealed(_key: string, value: unknown): unknown {
  const isTool = (value as { kind?: unknown } | null)?.kind === 'tool';
  return isTool ? { kind: 'tool' } : value;
}

/** What those lessons open, as it is before it is sealed. */
const choicesOf = ({ course, items }: CourseContents): string =>
  JSON.stringify([course, ...items].map(({ ltiToolId, ltiParams }) => [ltiToolId, ltiParams]));

async function wordsOf({ bytes }: ZipEntry): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of bytes) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString();
}

async function* noting(bytes: ZipEntry['bytes'], hash: Hash): AsyncGenerator<Buffer> {
  for await (const chunk of bytes) {
    hash.update(chunk);
    yield chunk;
  }
}

/**
 * Passes on what goes in a file, and knows afterwards what was in it. Two files of a course that
 * did not change have the same digest here, even when their bytes differ.
 */
export function notedEntries(contents: CourseContents, entries: AsyncIterable<ZipEntry>) {
  const hash = createHash('sha256').update(choicesOf(contents));
  async function* passedOn(): AsyncGenerator<ZipEntry> {
    for await (const entry of entries) {
      const { name, size } = entry;
      if (name === COURSE_JSON) {
        const words = await wordsOf(entry);
        hash.update(JSON.stringify(JSON.parse(words, withoutSealed)));
        yield { name, size, bytes: [Buffer.from(words)] };
      } else {
        hash.update(JSON.stringify([name, size]));
        yield { name, size, bytes: noting(entry.bytes, hash) };
      }
    }
  }
  return {
    entries: passedOn(),
    /** SHA-256 of all of it. Only after the last entry was read. */
    digest: () => hash.digest('hex'),
  };
}
