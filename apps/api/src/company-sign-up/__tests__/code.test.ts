import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { codeHash, matchesCode, newCode } from '../code.js';

it('makes a six-digit code and binds the stored digest to this request', async () => {
  expect(newCode()).toMatch(/^[0-9]{6}$/);
  expect(newCode(10)).toMatch(/^[0-9]{10}$/);
  const id = randomUUID();
  const hash = await codeHash(id, '003210');
  expect(hash).not.toBe('003210');
  expect(matchesCode(hash, await codeHash(id, '003210'))).toBe(true);
  expect(matchesCode(hash, await codeHash(id, '003211'))).toBe(false);
  expect(matchesCode(hash, await codeHash(randomUUID(), '003210'))).toBe(false);
  expect(matchesCode('invalid', hash)).toBe(false);
});
