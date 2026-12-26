import { LtiToolInput } from '@open-lms/contracts';

export type Custom = LtiToolInput['custom'];

/** What is wrong with the typed parameters, and on which line, counted from 1. */
export type CustomFault =
  { kind: 'no_equals' | 'name' | 'twice' | 'value'; line: number } | { kind: 'too_many' };
export type CustomRead = { ok: true; custom: Custom } | { ok: false; fault: CustomFault };

// The rules of the API, so that they are written down once.
const Rules = LtiToolInput.shape.custom;
const isTaken = (name: string, value: string): boolean =>
  Rules.safeParse(Object.fromEntries([[name, value]])).success;

function faultOf(text: string, name: string, seen: ReadonlyMap<string, string>) {
  if (!text.includes('=')) {
    return 'no_equals';
  }
  if (!isTaken(name, '')) {
    return 'name';
  }
  if (seen.has(name)) {
    return 'twice';
  }
  return isTaken(name, valueOf(text)) ? null : 'value';
}

const nameOf = (text: string): string => text.split('=', 1)[0]?.trim() ?? '';
const valueOf = (text: string): string => text.slice(text.indexOf('=') + 1).trim();

/** The parameters of the box: one `name=value` on each line, split at the first `=`. */
export function readCustom(typed: string): CustomRead {
  const seen = new Map<string, string>();
  for (const [at, line] of typed.split('\n').entries()) {
    const text = line.trim();
    if (text === '') {
      continue;
    }
    const name = nameOf(text);
    const kind = faultOf(text, name, seen);
    if (kind) {
      return { ok: false, fault: { kind, line: at + 1 } };
    }
    seen.set(name, valueOf(text));
  }
  const custom = Object.fromEntries(seen);
  return Rules.safeParse(custom).success
    ? { ok: true, custom }
    : { ok: false, fault: { kind: 'too_many' } };
}

export const linesOf = (custom: Custom): string =>
  Object.entries(custom)
    .map(([name, value]) => `${name}=${value}`)
    .join('\n');

/** Whether the box can show these without changing them. A line break in a value does not fit. */
export function fitsLines(custom: Custom): boolean {
  const read = readCustom(linesOf(custom));
  const names = Object.keys(custom);
  return (
    read.ok &&
    names.length === Object.keys(read.custom).length &&
    names.every((name) => read.custom[name] === custom[name])
  );
}

/** Whether a value asks the LMS to fill something in, which we do not do. */
export const hasVariable = (typed: string): boolean =>
  typed.split('\n').some((line) => /^[^=]*=\s*\$\w/.test(line));
