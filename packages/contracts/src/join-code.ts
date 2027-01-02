/** No 0, O, 1, I or L: a code is read aloud and typed from a board. */
export const JOIN_CODE_LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const JOIN_CODE_LENGTH = 8;

const CODE = new RegExp(`^[${JOIN_CODE_LETTERS}]{${JOIN_CODE_LENGTH}}$`);
const HALF = JOIN_CODE_LENGTH / 2;

/** What was typed, as it is kept: without case, spaces and dashes. Null when it is no code. */
export function joinCodeOf(typed: string): string | null {
  const code = typed.replace(/[\s-]/g, '').toUpperCase();
  return CODE.test(code) ? code : null;
}

/** In two groups, as people see it. */
export const shownJoinCode = (code: string): string => `${code.slice(0, HALF)} ${code.slice(HALF)}`;
