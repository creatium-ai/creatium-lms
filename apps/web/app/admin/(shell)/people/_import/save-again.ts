import { IMPORT_CHANGED_SINCE } from '@open-lms/contracts';
import { pause } from './find-out';
import { NO_ANSWER, type Refused, type SendEnd } from './send';

const FIRST_MS = 5_000;
const EVERY_MS = 10_000;
const UNTIL_MS = 3 * 60_000;

const CANNOT_TELL: ReadonlySet<string> = new Set([
  ...NO_ANSWER,
  'auth_unavailable',
  'database_unavailable',
]);

/** Whether the first save may still be running, or be done without this page knowing. */
export const mayBeSaved = ({ code, problems }: Refused): boolean =>
  CANNOT_TELL.has(code) || (code === 'conflict' && !problems.includes(IMPORT_CHANGED_SINCE));

export interface Saving<Answer> {
  /** Sends the very same save. The API has to do nothing twice. */
  send: () => Promise<SendEnd<Answer>>;
  /** Ends the asking, not what the API is doing. */
  signal: AbortSignal;
  onLost: () => void;
  /** The refusals that the API gives only after it looked for an earlier save. */
  settledBy?: readonly string[];
}

export interface Saved<Answer> {
  end: SendEnd<Answer>;
  /** An answer was lost, and nothing since says whether the file is saved. */
  unsure: boolean;
}

/** Sends it every few seconds until an answer says how it stands, or for three minutes. */
async function askAgain<Answer>(
  { send, signal }: Pick<Saving<Answer>, 'send' | 'signal'>,
  first: SendEnd<Answer>,
): Promise<SendEnd<Answer>> {
  const until = Date.now() + UNTIL_MS;
  let end = first;
  for (let wait = FIRST_MS; !signal.aborted && Date.now() < until; wait = EVERY_MS) {
    await pause(Math.min(wait, until - Date.now()), signal);
    if (signal.aborted || Date.now() >= until) {
      break;
    }
    end = await send();
    if (end.ok || !mayBeSaved(end)) {
      break;
    }
  }
  return end;
}

/**
 * Saves a file. When the answer is lost the very same save is sent again: the API says what is
 * there, and does nothing twice.
 */
export async function saveAgain<Answer>(saving: Saving<Answer>): Promise<Saved<Answer>> {
  const { send, signal, onLost, settledBy = [] } = saving;
  const first = await send();
  if (first.ok || !NO_ANSWER.has(first.code)) {
    return { end: first, unsure: false };
  }
  if (!signal.aborted) {
    onLost();
  }
  const end = await askAgain(saving, first);
  const settled = end.ok || [end.code, ...end.problems].some((why) => settledBy.includes(why));
  return { end, unsure: !settled };
}
