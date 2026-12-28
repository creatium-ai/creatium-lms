import {
  isChanged,
  keepParts,
  taken,
  type Clash,
  type Part,
} from '../(shell)/courses/_form/keep-parts';
import { fieldsToSend } from './fields-to-send';

/** What a form knows of the thing it changes. */
export interface Seen<T> {
  was: T;
  /** The saves since that got no answer: each of them may have been stored. */
  lost: readonly T[];
}

/** What someone else saved first. */
export interface Theirs {
  /** What was typed here too, so the person decides by saving again. */
  clashes: Clash[];
  /** They changed something nobody typed over, and the form shows it now. */
  hasOthers: boolean;
}

/** Only what the form changed, so nobody else's change is undone, each with what was seen there. */
export type Change<T> = Partial<T> & { was: Partial<T> };

/** What an answer tells about the thing. `now`: as someone else has saved it, if it can be read. */
export type Heard<T> = { kind: 'moved'; now: T | null } | { kind: 'lost' } | { kind: 'other' };

export interface Sending<T, Answer> {
  /** What can be changed here. The rest of the values is only shown. */
  parts: readonly Part<T>[];
  send: (change: Change<T>) => Promise<Answer>;
  hear: (answer: Answer) => Heard<T>;
}

export interface Saved<T, Answer> {
  /** Left out when there was nothing to send. */
  answer?: Answer;
  /** What the form has to show now. */
  values: T;
  seen: Seen<T>;
  /** Left out when there is nothing to say. Null: what they saved could not be read. */
  theirs?: Theirs | null;
}

export function changeOf<T extends object>(
  typed: T,
  { was, lost }: Seen<T>,
  parts: readonly Part<T>[],
): Change<T> | null {
  const own = parts.flatMap(({ fields }) => fields);
  const fields = fieldsToSend(typed, was, lost).filter((field) => own.includes(field));
  return fields.length > 0 ? { ...taken(typed, fields), was: taken(was, fields) } : null;
}

const sayTheirs = <T>(before: readonly T[], typed: T, now: T, parts: readonly Part<T>[]) =>
  parts.some((part) => !isChanged(before, typed, part) && isChanged(before, now, part));

/**
 * Sends what was typed over what was `seen`. When someone else saved the same first, the form takes
 * the thing as it is now around what was typed. What a save of its own that got no answer has stored
 * is nobody else's, so the change goes on top of that without a question.
 */
export async function saveSeen<T extends object, Answer>(
  typed: T,
  seen: Seen<T>,
  sending: Sending<T, Answer>,
): Promise<Saved<T, Answer>> {
  const { parts, send, hear } = sending;
  const change = changeOf(typed, seen, parts);
  if (!change) {
    return { values: typed, seen };
  }
  const answer = await send(change);
  const heard = hear(answer);
  if (heard.kind === 'lost') {
    return { answer, values: typed, seen: { ...seen, lost: [...seen.lost, typed] } };
  }
  if (heard.kind === 'other') {
    return { answer, values: typed, seen };
  }
  if (!heard.now) {
    return { answer, values: typed, seen, theirs: null };
  }
  const { values, clashes } = keepParts(seen.was, typed, heard.now, parts, seen.lost);
  const now = { was: heard.now, lost: [] };
  if (clashes.length === 0) {
    return saveSeen(values, now, sending);
  }
  const hasOthers = sayTheirs([seen.was, ...seen.lost], typed, heard.now, parts);
  return { answer, values, seen: now, theirs: { clashes, hasOthers } };
}
