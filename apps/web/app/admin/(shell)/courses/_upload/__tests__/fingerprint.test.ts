// Node's File can be read; jsdom's cannot.
// @vitest-environment node
import { expect, it } from 'vitest';
import { fingerprintOf } from '../fingerprint';

const MB = 1024 * 1024;
const film = (change?: { at: number }) => {
  const bytes = new Uint8Array(4 * MB).fill(7);
  if (change) {
    bytes.fill(8, change.at);
  }
  return new File([bytes], 'film.mp4');
};

it('is the same for the same bytes, whatever the file is called', async () => {
  const print = await fingerprintOf(film());
  expect(print).not.toBe('');
  expect(await fingerprintOf(new File([film()], 'copy.mp4'))).toBe(print);
});

it.each([0, 2 * MB, 4 * MB - 1])('is another one when the bytes differ from %i on', async (at) => {
  expect(await fingerprintOf(film({ at }))).not.toBe(await fingerprintOf(film()));
});

it('is taken of a file smaller than one look', async () => {
  const one = await fingerprintOf(new File(['a'], 'a.mp4'));
  expect(one).not.toBe(await fingerprintOf(new File(['b'], 'a.mp4')));
});

it('is empty when the file cannot be read', async () => {
  const lost = { size: 9, slice: () => ({ arrayBuffer: () => Promise.reject(new Error('gone')) }) };
  expect(await fingerprintOf(lost as unknown as File)).toBe('');
});
