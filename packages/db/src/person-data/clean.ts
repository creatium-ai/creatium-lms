import { storedDetails } from '../audit.js';
import { type PersonRow } from './types.js';

const LEFT_OUT = '[left out]';
const EMAIL = /[^\s@"'<>(),;:\\/]{1,64}@[^\s@"'<>(),;:\\/]{1,255}\.[a-z]{2,63}/gi;
// Lesson content can save its own address, which has the secret of its launch in it.
const LAUNCH_ADDRESS = /(\/(?:scorm|cmi5)\/(?:play|fetch)\/)[\w-]+/g;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function cleanText(text: string, email: string): string {
  const safe = text.replace(LAUNCH_ADDRESS, '$1-');
  return safe.includes('@')
    ? safe.replace(EMAIL, (found) => (found.toLowerCase() === email ? found : LEFT_OUT))
    : safe;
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
  return isObject(value)
    ? Object.fromEntries(
        Object.entries(value).map(([key, one]) => [
          cleanText(key, email),
          cleanSaved(one, email, depth + 1),
        ]),
      )
    : value;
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

const IS_TEXT = /^(text\/|application\/(json|xml|[\w.-]+\+(json|xml))\b)/i;

/** A saved document as text, or as base64 when it is something else, such as a picture. */
export function cleanDocument(row: PersonRow, email: string): PersonRow {
  const bytes = Buffer.from(String(row.content), 'base64');
  const isText = IS_TEXT.test(String(row.content_type)) && !bytes.includes(0);
  return {
    ...row,
    document_id: cleanSaved(row.document_id, email),
    ...(isText
      ? { content: cleanText(bytes.toString('utf8'), email) }
      : { content_base64: row.content, content: undefined }),
  };
}

const isId = (value: unknown): boolean => typeof value === 'string' && UUID.test(value);

/** A record's details by the rules of its action, without ids: what they name has its own field. */
export function cleanLogRecord(row: PersonRow): PersonRow {
  const details = Object.entries(storedDetails(String(row.action), row.details));
  return { ...row, details: Object.fromEntries(details.filter(([, value]) => !isId(value))) };
}
