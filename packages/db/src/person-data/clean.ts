import { storedDetails } from '../audit.js';
import { type PersonRow } from './types.js';

export const LEFT_OUT = '[left out]';
// Look back only from @, %40 or %2540 so a long word is scanned once, even with an address at its end.
const EMAIL =
  /(?<=("[^"\r\n]{1,64}"|[^\s@"'<>(),;:\\/]{1,64}))(?:@|%(?:25)?40(?!%40))([^\s@"'<>(),;:\\/?&#]{1,255}\.[\p{L}\p{M}]{2,63})/gu;
// Lesson content can save its own address, which has the secret of its launch in it.
const SLASH = String.raw`(?:\\?/|%(?:25)?2f)`;
const LAUNCH_ADDRESS = new RegExp(
  `(${SLASH}(?:scorm|cmi5)${SLASH}(?:play|fetch)${SLASH})[\\w-]+`,
  'gi',
);
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const addressOf = (text: string): string => text.toLowerCase().replace(/^"([^"]*)"@/, '$1@');

export function cleanText(text: string, email: string): string {
  const safe = text.replace(LAUNCH_ADDRESS, '$1-');
  const kept: string[] = [];
  let from = 0;
  for (const match of safe.matchAll(EMAIL)) {
    const [end, before, domain] = match;
    // A link can name several people in separate query parameters.
    const local = before.replace(/^[^"]*[?&][\w.-]+=(?=.)/, '');
    if (addressOf(`${local}@${domain}`) === addressOf(email)) {
      continue;
    }
    kept.push(safe.slice(from, match.index - local.length), LEFT_OUT);
    from = match.index + end.length;
  }
  kept.push(safe.slice(from));
  return kept.join('');
}

// Deeper than any lesson needs. Without an end, one made to be deep would stop the whole file.
const DEEPEST = 100;

/** What lesson content saved, without the email of anybody else and without launch addresses. */
export function cleanSaved(value: unknown, email: string, depth = 0): unknown {
  if (typeof value === 'string') {
    return cleanText(value, email);
  }
  if (depth > DEEPEST) {
    return LEFT_OUT;
  }
  if (Array.isArray(value)) {
    return value.map((one) => cleanSaved(one, email, depth + 1));
  }
  if (!isObject(value)) {
    return value;
  }
  const cleaned = new Map<string, unknown>();
  let number = 1;
  for (const [key, one] of Object.entries(value)) {
    const name = cleanText(key, email);
    let unique = name;
    // A lesson can use an address as a key, or even use our placeholder itself.
    while (unique !== key && (cleaned.has(unique) || Object.hasOwn(value, unique))) {
      number += 1;
      unique = `[left out ${number}]`;
    }
    cleaned.set(unique, cleanSaved(one, email, depth + 1));
  }
  return Object.fromEntries(cleaned);
}

/** For words that somebody typed or a lesson saved: these columns, without the email of anybody else. */
export const cleanColumns =
  (...names: readonly string[]) =>
  (row: PersonRow, email: string): PersonRow => ({
    ...row,
    ...Object.fromEntries(names.map((name) => [name, cleanSaved(row[name], email)])),
  });
export const cleanState = cleanColumns('state');
export const cleanLive = cleanColumns('live');
export const cleanRecord = cleanColumns('record');
export const cleanAnswers = cleanColumns('answers');
export const cleanNote = cleanColumns('text');
export const cleanTerm = cleanColumns('term', 'meaning');
export const cleanBody = cleanColumns('body');
/** Both are text somebody typed. */
export const cleanPost = cleanColumns('title', 'body');

/** An object can be a person too. Only a thing to learn from is kept, by its id and its names. */
function activityOf(object: unknown): unknown {
  if (!isObject(object) || (object.objectType ?? 'Activity') !== 'Activity') {
    return undefined;
  }
  const { name, description, type } = isObject(object.definition) ? object.definition : {};
  return { id: object.id, name, description, type };
}

/**
 * What the person did, on what, when and with what result. The rest of a statement can name an
 * instructor, a team or whoever vouched for it, so it is never copied.
 */
export function cleanStatement(row: PersonRow, email: string): PersonRow {
  const { statement: given, ...rest } = row;
  const statement = isObject(given) ? given : {};
  const { verb, result, timestamp } = statement;
  const kept = { verb, object: activityOf(statement.object), result, timestamp };
  return { ...rest, statement: cleanSaved(kept, email) };
}

/** An id, or a list of them. */
const isId = (value: unknown): boolean =>
  Array.isArray(value)
    ? value.length > 0 && value.every(isId)
    : typeof value === 'string' && UUID.test(value);

/** Notes the staff wrote for each other, by the action that keeps them. */
const FOR_STAFF: Readonly<Record<string, string>> = {
  'enrolment.marked_complete': 'reason',
  'enrolment.lesson_marked': 'reason',
};

/** A record's details by the rules of its action, without ids: what they name has its own field. */
export function cleanLogRecord(row: PersonRow): PersonRow {
  const action = String(row.action);
  const details = Object.entries(storedDetails(action, row.details)).filter(
    ([name, value]) => !isId(value) && name !== FOR_STAFF[action],
  );
  return { ...row, details: Object.fromEntries(details) };
}
