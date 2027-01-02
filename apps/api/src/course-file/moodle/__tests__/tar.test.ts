import { buffer } from 'node:stream/consumers';
import { describe, expect, it } from 'vitest';
import { COURSE_FILE_LIMITS } from '../../limits.js';
import { listTar } from '../tar.js';
import { type TarEntry, tarOf, withFile } from './backup-builder.js';

const LIMITS = COURSE_FILE_LIMITS;
const listed = (entries: readonly TarEntry[], limits = LIMITS) =>
  withFile(tarOf(entries), async (path) => {
    const { files, open } = await listTar(path, limits);
    const read: [string, string][] = [];
    for (const file of files) {
      read.push([file.name, (await buffer(open(file))).toString()]);
    }
    return read;
  });
const refused = (entries: readonly TarEntry[], limits = LIMITS) =>
  expect(listed(entries, limits)).rejects;

describe('the files in a tar', () => {
  it('are found with their bytes, also an empty one and one with a long name', async () => {
    const files = await listed([
      { name: 'activities/', kind: '5' },
      { name: 'a.xml', data: 'One' },
      { name: 'empty' },
      { name: 'b.xml', prefix: 'activities/page_1', data: 'x'.repeat(600) },
    ]);
    expect(files).toEqual([
      ['a.xml', 'One'],
      ['empty', ''],
      ['activities/page_1/b.xml', 'x'.repeat(600)],
    ]);
  });

  it.each([
    ['a path out of it', { name: '../up.xml' }, 'unsafe_path'],
    ['a path from the root', { name: '/etc/passwd' }, 'unsafe_path'],
    ['a drive', { name: 'C:/a.xml' }, 'unsafe_path'],
    ['a path out of it in the prefix', { name: 'a.xml', prefix: '../..' }, 'unsafe_path'],
    ['a symbolic link', { name: 'link', kind: '2' }, 'unsupported_entry'],
    ['a hard link', { name: 'link', kind: '1' }, 'unsupported_entry'],
    ['a device', { name: 'tty', kind: '3' }, 'unsupported_entry'],
    ['a long name of another kind', { name: 'long', kind: 'L' }, 'unsupported_entry'],
    ['a header that was changed', { name: 'a.xml', damaged: true }, 'not_a_zip'],
    ['more bytes than there are', { name: 'a.xml', size: 9_000_000 }, 'not_a_zip'],
  ])('are refused with %s', async (_what, entry, code) => {
    await refused([{ name: 'first' }, entry]).toMatchObject({ code });
  });

  it('are refused when two are one file on some disk', async () => {
    await refused([{ name: 'a.xml' }, { name: 'A.xml' }]).toMatchObject({ code: 'duplicate_path' });
  });

  it('are refused when they are too many, folders too, or one is too large', async () => {
    const entries = [{ name: 'a', kind: '5' }, { name: 'b' }, { name: 'c', data: 'four' }];
    await refused(entries, { ...LIMITS, maxFiles: 2 }).toMatchObject({ code: 'too_many_files' });
    await refused(entries, { ...LIMITS, maxFileBytes: 3 }).toMatchObject({
      code: 'file_too_large',
    });
    expect(await listed(entries, { ...LIMITS, maxFiles: 3, maxFileBytes: 4 })).toHaveLength(2);
  });

  it('are none in something else', async () => {
    const work = withFile(Buffer.from('x'.repeat(1024)), (path) => listTar(path, LIMITS));
    await expect(work).rejects.toMatchObject({ code: 'not_a_zip' });
  });
});
