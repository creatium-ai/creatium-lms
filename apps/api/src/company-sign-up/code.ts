import { randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);

export const newCode = (digits = 6): string =>
  randomInt(10 ** digits)
    .toString()
    .padStart(digits, '0');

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
