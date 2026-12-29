import { isUtf8 } from 'node:buffer';
import { addressOf, cleanSaved, cleanText, LEFT_OUT } from './clean.js';
import { type PersonRow } from './types.js';

// What an address looks like in the bytes of a picture or a PDF. It looks back from the @, so long
// runs of letters cost nothing.
const RAW_ADDRESS =
  /(?<=([\w.+-]{1,64}))(?:@|%40)(([a-z\d-]{1,63})(?:\.[a-z\d-]{1,63}){0,8}\.[a-z]{2,63})/gi;
const BEFORE_WORD = /[\s<>("':]/;
const WIDE_LETTERS = /(?:[^\0]\0){4,}/g;
const LAUNCH = /(?:scorm|cmi5)(?:\\?\/|%(?:25)?2f)(?:play|fetch)/i;

const isText = (type: string): boolean => /^\s*text\/|[/+](?:json|xml|javascript)\b/i.test(type);
const charsetOf = (type: string): string | undefined =>
  /;\s*charset\s*=\s*["']?([\w.:-]+)/i.exec(type)?.[1];

function decoderOf(charset: string): TextDecoder | undefined {
  try {
    return new TextDecoder(charset, { fatal: true });
  } catch {
    return undefined;
  }
}

function decoded(bytes: Buffer, charset: string): string | undefined {
  try {
    const text = decoderOf(charset)?.decode(bytes);
    // A zero says that it is something else, such as UTF-16 that is called UTF-8.
    return text?.includes('\0') ? undefined : text;
  } catch {
    return undefined;
  }
}

const MARKS = new Map([
  ['fffe', 'utf-16le'],
  ['feff', 'utf-16be'],
]);

/** By its first bytes, then by what the lesson called it. Without either only UTF-8 is certain. */
function documentText(bytes: Buffer, declared: string | undefined): string | undefined {
  const mark = MARKS.get(bytes.toString('hex', 0, 2));
  if (mark !== undefined) {
    return decoded(bytes, mark);
  }
  const plain = !bytes.includes(0) && isUtf8(bytes) ? bytes.toString('utf8') : undefined;
  // UTF-16 with an address in it has zeros. Without any, the lesson may have named it wrongly.
  if (declared === undefined || (plain !== undefined && /^utf-?16/i.test(declared))) {
    return plain;
  }
  return decoded(bytes, declared) ?? plain;
}

/** Whether bytes that cannot be read as text may name somebody else, or open a lesson. */
function mayNameOthers(bytes: Buffer, type: string, email: string): boolean {
  const charset = charsetOf(type);
  if (charset !== undefined && decoderOf(charset) === undefined) {
    return true;
  }
  // Without the zeros between its letters, UTF-16 shows its addresses too.
  const raw = bytes.toString('latin1').replace(WIDE_LETTERS, (run) => run.replaceAll('\0', ''));
  if (LAUNCH.test(raw)) {
    return true;
  }
  return isText(type) || charset !== undefined
    ? /@|%40/.test(raw)
    : [...raw.matchAll(RAW_ADDRESS)].some((found) => isOfAnother(found, email));
}

/** One letter on both sides, as in a@b.co, is mostly chance, unless it is a word of its own. */
function isOfAnother(found: RegExpExecArray, email: string): boolean {
  const [, name, domain, label] = found;
  const isChance =
    name.length + label.length === 2 && !BEFORE_WORD.test(found.input[found.index - 2] ?? ' ');
  return !isChance && addressOf(`${name}@${domain}`) !== addressOf(email);
}

/**
 * A saved document as text, or as base64 when it is something else, such as a picture. What cannot
 * be read as text and may name others is left out: nothing could be taken out of it.
 */
export function cleanDocument(row: PersonRow, email: string): PersonRow {
  const bytes = Buffer.from(String(row.content), 'base64');
  const type = typeof row.content_type === 'string' ? row.content_type : '';
  const text = documentText(bytes, charsetOf(type));
  const document = { ...row, document_id: cleanSaved(row.document_id, email) };
  if (text !== undefined) {
    return { ...document, content: cleanText(text, email) };
  }
  return mayNameOthers(bytes, type, email)
    ? { ...document, content: LEFT_OUT }
    : { ...document, content_base64: row.content, content: undefined };
}
