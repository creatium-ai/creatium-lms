import { randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { LONG_CODE } from '@open-lms/contracts';

const derive = promisify(scrypt);

export const newCode = (): string => randomInt(1_000_000).toString().padStart(6, '0');

const oneOf = (characters: string): string => characters.charAt(randomInt(characters.length));

export const newLongCode = (): string =>
  oneOf(LONG_CODE.first) +
  Array.from({ length: LONG_CODE.length - 1 }, () => oneOf(LONG_CODE.others)).join('');

/** Takes the place of a code that was right. Too long to guess, so the page can wait for a password. */
export const newProof = (): string => randomBytes(32).toString('base64url');

/** Each request gets its own random UUID, also used as the salt for its short code. */
export async function codeHash(id: string, code: string): Promise<string> {
  const digest = (await derive(code, id, 32)) as Buffer;
  return digest.toString('hex');
}

export function matchesCode(stored: string, tried: string): boolean {
  const expected = Buffer.from(stored, 'hex');
  const actual = Buffer.from(tried, 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
