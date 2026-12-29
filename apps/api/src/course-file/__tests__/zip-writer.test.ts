import { randomBytes } from 'node:crypto';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { onDisk } from '../../scorm/package/__tests__/packages.js';
import { listZip } from '../../scorm/package/zip.js';
import { COURSE_FILE_LIMITS } from '../limits.js';
import { zipBytes, type ZipEntry, zipOf } from '../zip-writer.js';
import { foreignReaders, unpackedBy } from './foreign-readers.js';

const FILES = new Map<string, Buffer>([
  ['course.json', Buffer.from('{"title":"Übung"}')],
  ['packages/1/Übungen/Größe und Maß.html', Buffer.from('<p>Grüße</p>')],
  ['packages/1/empty.txt', Buffer.alloc(0)],
  ['videos/1.mp4', randomBytes(300_000)],
]);

const inPieces = (bytes: Buffer): Buffer[] =>
  Array.from({ length: Math.ceil(bytes.length / 65_536) }, (_, at) =>
    bytes.subarray(at * 65_536, (at + 1) * 65_536),
  );

const entries = (files: ReadonlyMap<string, Buffer> = FILES): ZipEntry[] =>
  [...files].map(([name, bytes]) => ({ name, size: bytes.length, bytes: inPieces(bytes) }));

async function* oneByOne(all: readonly ZipEntry[]) {
  yield* all;
}

async function written(all: readonly ZipEntry[]): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of zipOf(oneByOne(all))) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

describe('a zip that is written as it is read', () => {
  it('is as large as was said before', async () => {
    expect((await written(entries())).length).toBe(zipBytes(entries()));
    expect((await written([])).length).toBe(zipBytes([]));
  });

  it('is taken by the reader an import has, every file with its size and checksum', async () => {
    const files = new Map([...FILES, ['packages/1/日本語/一.txt', Buffer.from('一')]]);
    const path = await onDisk(await written(entries(files)));
    const listing = await listZip(path, COURSE_FILE_LIMITS);
    expect(listing.files.map(({ name }) => name)).toEqual([...files.keys()]);
    for (const file of listing.files) {
      const chunks: Buffer[] = [];
      for await (const chunk of listing.open(file)) {
        chunks.push(chunk as Buffer);
      }
      expect(Buffer.concat(chunks).equals(files.get(file.name) as Buffer)).toBe(true);
    }
  });

  it('says nothing about when it was made, so two of the same are alike', async () => {
    expect((await written(entries())).equals(await written(entries()))).toBe(true);
  });

  it('is not finished when a file turns out shorter or longer than it was said to be', async () => {
    for (const size of [2, 4]) {
      const wrong = [{ name: 'a.txt', size, bytes: [Buffer.from('abc')] }];
      await expect(written(wrong)).rejects.toThrow(`a.txt has 3 bytes in place of ${size}`);
    }
  });

  it('opens a file only once the one before is written', async () => {
    const seen: string[] = [];
    const lazy = ['a', 'b'].map((name) => ({
      name,
      size: 1,
      bytes: (async function* () {
        seen.push(`open ${name}`);
        yield Buffer.from(name);
        seen.push(`done ${name}`);
      })(),
    }));
    await written(lazy);
    expect(seen).toEqual(['open a', 'done a', 'open b', 'done b']);
  });
});

describe('programs that are not ours', () => {
  const readers = foreignReaders();

  it.skipIf(readers.length === 0).each(readers)(
    '$name: unpacks every file, also with umlauts in its name',
    async (reader) => {
      const path = await onDisk(await written(entries()));
      const unpacked = await unpackedBy(reader, path, join(dirname(path), 'out'));
      expect([...unpacked.keys()].sort()).toEqual([...FILES.keys()].sort());
      for (const [name, bytes] of FILES) {
        expect(unpacked.get(name)?.equals(bytes)).toBe(true);
      }
    },
  );

  it.skipIf(readers.length === 0).each(readers)(
    '$name: would notice a wrong checksum',
    async (reader) => {
      const zip = await written(entries(new Map([['a.txt', Buffer.from('some words')]])));
      zip[zip.indexOf('some words')] += 1;
      const path = await onDisk(zip);
      await expect(unpackedBy(reader, path, join(dirname(path), 'out'))).rejects.toThrow(
        'it stopped with',
      );
    },
  );
});
