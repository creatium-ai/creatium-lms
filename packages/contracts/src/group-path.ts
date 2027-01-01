import { z } from 'zod';

// Characters nobody sees: two names that look the same must be the same. The joiners U+200C and
// U+200D stay, because Persian words and joined emoji are written with them.
export const NO_INVISIBLE_CHARACTERS =
  /^[^\u00AD\u061C\u200B\u200E\u200F\u2060\u202A-\u202E\u2066-\u2069]*$/u;

// Match the full sign-in claim exactly. Trimming or case-folding could grant a different group.
const groupKey = z
  .string()
  .max(512)
  .regex(NO_INVISIBLE_CHARACTERS, 'Invisible characters are not allowed')
  .regex(
    /^[^\p{Cc}\p{Cs}\u2028\u2029]*$/u,
    'Use valid Unicode without control characters or line breaks',
  );

export const GroupPath = groupKey.refine(
  (path) =>
    path.startsWith('/') &&
    path
      .slice(1)
      .split('/')
      .every((name) => name.trim().length > 0),
  'Give the full group path, starting with / and with a name after each /',
);

// The alias cannot contain a colon. Everything after the second colon is the literal name.
export const SamlGroupKey = groupKey.regex(/^saml:[\w-]+:\s*\S/u, 'Use saml:<alias>:<group name>');
