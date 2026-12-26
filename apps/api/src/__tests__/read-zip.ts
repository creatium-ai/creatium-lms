import { type Readable } from 'node:stream';
import { crc32 } from 'node:zlib';
import yauzl, { type Entry, type ZipFile } from 'yauzl';

const opened = (bytes: Buffer): Promise<ZipFile> =>
  new Promise((resolve, reject) => {
    yauzl.fromBuffer(bytes, { lazyEntries: true }, (err, zip) =>
      err ? reject(err) : resolve(zip),
    );
  });

const contentOf = (zip: ZipFile, entry: Entry): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    zip.openReadStream(entry, (err, stream) => {
      if (err) {
        reject(err);
        return;
      }
      stream.toArray().then((pieces) => resolve(Buffer.concat(pieces as Buffer[])), reject);
    });
  });

/** The files of a ZIP as text, by a reader that is not ours, each with its checksum checked. */
export async function readZip(bytes: Buffer): Promise<Record<string, string>> {
  const zip = await opened(bytes);
  const files: Record<string, string> = {};
  await new Promise<void>((resolve, reject) => {
    zip.on('entry', (entry: Entry) => {
      contentOf(zip, entry).then((content) => {
        if (crc32(content) !== entry.crc32) {
          reject(new Error(`wrong checksum of ${entry.fileName}`));
          return;
        }
        files[entry.fileName] = content.toString('utf8');
        zip.readEntry();
      }, reject);
    });
    zip.once('end', resolve);
    zip.once('error', reject);
    zip.readEntry();
  });
  return files;
}

type Parsed = (err: Error | null, body: Buffer) => void;

/** For `parse` of a request: superagent has no reader of its own for a ZIP. */
export function asBytes(answer: unknown, done: Parsed): void {
  (answer as Readable).toArray().then(
    (pieces) => done(null, Buffer.concat(pieces as Buffer[])),
    (err: Error) => done(err, Buffer.alloc(0)),
  );
}
