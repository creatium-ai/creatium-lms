import { isUtf8 } from 'node:buffer';
import { storedDetails } from '../audit.js';
import { type PersonRow } from './types.js';

const LEFT_OUT = '[left out]';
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

const addressOf = (text: string): string => text.toLowerCase().replace(/^"([^"]*)"@/, '$1@');

function cleanText(text: string, email: string): string {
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

const cleanColumn =
  (column: string) =>
  (row: PersonRow, email: string): PersonRow => ({
    ...row,
    [column]: cleanSaved(row[column], email),
  });
export const cleanState = cleanColumn('state');
export const cleanLive = cleanColumn('live');
export const cleanRecord = cleanColumn('record');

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

// A lesson that omits the type gets application/octet-stream, even for text.
function documentText(bytes: Buffer): string | undefined {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes);
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes);
  }
  return !bytes.includes(0) && isUtf8(bytes) ? bytes.toString('utf8') : undefined;
}

/** A saved document as text, or as base64 when it is something else, such as a picture. */
export function cleanDocument(row: PersonRow, email: string): PersonRow {
  const text = documentText(Buffer.from(String(row.content), 'base64'));
  return {
    ...row,
    document_id: cleanSaved(row.document_id, email),
    ...(text !== undefined
      ? { content: cleanText(text, email) }
      : { content_base64: row.content, content: undefined }),
  };
}

const isId = (value: unknown): boolean => typeof value === 'string' && UUID.test(value);

/** A record's details by the rules of its action, without ids: what they name has its own field. */
export function cleanLogRecord(row: PersonRow): PersonRow {
  const details = Object.entries(storedDetails(String(row.action), row.details));
  return { ...row, details: Object.fromEntries(details.filter(([, value]) => !isId(value))) };
}
