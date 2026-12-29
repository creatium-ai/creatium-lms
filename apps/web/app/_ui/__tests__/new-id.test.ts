import { afterEach, describe, expect, it, vi } from 'vitest';
import { newId } from '../new-id';

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

afterEach(() => vi.unstubAllGlobals());

describe('an id made in the browser', () => {
  it('is a v4 id, another each time', () => {
    const made = Array.from({ length: 200 }, newId);
    expect(made.every((id) => V4.test(id))).toBe(true);
    expect(new Set(made).size).toBe(200);
  });

  it('is made over plain http, where there is no randomUUID', () => {
    const { getRandomValues } = crypto;
    vi.stubGlobal('crypto', { getRandomValues: getRandomValues.bind(crypto) });
    expect(newId()).toMatch(V4);
  });

  it('sets the version and the variant, whatever the bytes', () => {
    for (const byte of [0x00, 0xff]) {
      vi.stubGlobal('crypto', { getRandomValues: (bytes: Uint8Array) => bytes.fill(byte) });
      expect(newId()).toMatch(V4);
    }
  });
});
