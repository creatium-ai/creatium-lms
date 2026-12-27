// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { fileKeys } from '../keys';

const MIB = 1024 * 1024;
const SAME = { name: 'course.zip', lastModified: 1_700_000_000_000 };

/** A file of a bit over 2 MiB whose name, size and time are always the same. */
function fileWith(at: number, value: number): File {
  const bytes = new Uint8Array(2 * MIB + 10);
  bytes[at] = value;
  return new File([bytes], SAME.name, { lastModified: SAME.lastModified });
}

describe('the key of a try', () => {
  it('is the same for the same file, also when it was chosen anew', async () => {
    const keys = fileKeys();
    const key = await keys.of(fileWith(0, 1));
    expect(await keys.of(fileWith(0, 1))).toBe(key);
  });

  it.each([0, MIB, 2 * MIB + 9])('is another when only byte %d is another', async (at) => {
    const keys = fileKeys();
    const key = await keys.of(fileWith(at, 1));
    expect(await keys.of(fileWith(at, 2))).not.toBe(key);
    expect(await keys.of(fileWith(at, 1))).toBe(key);
  });

  it('is another once its course is there, and stays for the other file', async () => {
    const keys = fileKeys();
    const [one, two] = [await keys.of(fileWith(0, 1)), await keys.of(fileWith(0, 2))];
    keys.forget(one);
    expect(await keys.of(fileWith(0, 1))).not.toBe(one);
    expect(await keys.of(fileWith(0, 2))).toBe(two);
  });

  it('is another when the file that was sent cannot be read any more', async () => {
    const keys = fileKeys();
    const gone = fileWith(0, 1);
    const key = await keys.of(gone);
    gone.slice = () => {
      throw new DOMException('changed', 'NotReadableError');
    };
    expect(await keys.of(fileWith(0, 1))).not.toBe(key);
  });
});
