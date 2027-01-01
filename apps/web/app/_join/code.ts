import { CheckJoinBody, LONG_CODE } from '@open-lms/contracts';

const DIGITS = 6;
const WORD = /[A-Z0-9]+/g;

export const isWhole = (code: string): boolean => CheckJoinBody.shape.code.safeParse(code).success;

/** The code in what was typed or pasted: six digits, or the longer one that starts with a letter. */
export function codeIn(text: string): string {
  const typed = text.toUpperCase();
  const pasted = typed.match(WORD)?.find(isWhole);
  if (pasted) {
    return pasted;
  }
  const code = typed.replace(/[^A-Z0-9]/g, '');
  return /^[A-Z]/.test(code)
    ? code.slice(0, LONG_CODE.length)
    : code.replace(/\D/g, '').slice(0, DIGITS);
}
