import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { readZip } from '../../__tests__/read-zip.js';
import { zipWriter } from '../zip-writer.js';

const AT = new Date('2026-12-26T10:20:30Z');

describe('the ZIP writer', () => {
  it('writes files another reader can read, also when they are written side by side', async () => {
    const zip = zipWriter(AT);
    const one = zip.file('one.txt');
    const two = zip.file('two.json');
    zip.file('empty.txt');
    await one.write('Zoë ');
    await two.write('{"a":');
    await one.write('and 小林');
    await two.write('1}');

    const files = await readZip(Buffer.concat(await zip.finish()));

    expect(files).toEqual({ 'one.txt': 'Zoë and 小林', 'two.json': '{"a":1}', 'empty.txt': '' });
    expect(Object.keys(files)).toEqual(['one.txt', 'two.json', 'empty.txt']);
  });

  it('keeps large files right, and packs them', async () => {
    const zip = zipWriter(AT);
    const file = zip.file('large.txt');
    const hard = randomBytes(200_000).toString('hex');
    await file.write(hard);
    await file.write('a'.repeat(3_000_000));

    const bytes = Buffer.concat(await zip.finish());

    expect((await readZip(bytes))['large.txt']).toBe(hard + 'a'.repeat(3_000_000));
    expect(bytes.length).toBeLessThan(300_000);
  });

  it('stops at the write that goes over what all its files may hold together', async () => {
    const zip = zipWriter(AT, 150_000);
    const [one, two] = [zip.file('one.txt'), zip.file('two.txt')];
    // Random bytes as hex pack to about half: 100,000 for each of these.
    const hard = () => randomBytes(100_000).toString('hex');
    await one.write(hard());
    await two.write('a'.repeat(3_000_000));
    await expect(two.write(hard())).rejects.toMatchObject({ code: 'payload_too_large' });
  });

  it('counts what is packed only at the end, as all of a short file is', async () => {
    const written = async (most: number) => {
      const zip = zipWriter(AT, most);
      await zip.file('one.txt').write('Test account results and saved lesson progress');
      return zip.finish();
    };
    const whole = Buffer.concat(await written(1000));
    // Exactly as large as it may be, with the headers and the list at the end.
    expect(Buffer.concat(await written(whole.length))).toEqual(whole);
    const over = { code: 'payload_too_large' };
    await expect(written(whole.length - 1)).rejects.toMatchObject(over);
    await expect(written(10)).rejects.toMatchObject(over);
  });

  it('writes an empty ZIP', async () => {
    expect(await readZip(Buffer.concat(await zipWriter(AT).finish()))).toEqual({});
  });
});
