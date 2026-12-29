import { type DraftChange } from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { type Log } from '../http/request-context.js';
import { type LtiContext } from '../lti/context.js';

/** Who makes a change, and what is needed to save it and to tell of it. */
export interface By {
  db: Database;
  principal: Principal;
  requestId: string;
  log: Log;
  lti: () => LtiContext;
  /** A person applies it in the LMS, so it goes to a published course too. */
  mayChangePublished?: true;
}

export type ChangeKind = DraftChange['kind'];
/** The change of one kind. */
export type ChangeOf<Kind extends ChangeKind> = Extract<DraftChange, { kind: Kind }>;

/** One line for each change: ids and revisions, and never a word of what was written. */
export function logChange(
  { log, principal }: By,
  change: ChangeKind,
  ids: Record<string, string | number>,
): void {
  const assistant = principal.assistant?.client;
  log({ level: 'info', msg: 'draft course changed', change, assistant, ...ids });
}
