// What assistants asked for in a published course, as the real API lists it and decides on it.
import type { Course, DecidedChange, WaitingChange } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';

interface Kept {
  courseId: string;
  change: WaitingChange;
  state: DecidedChange['state'] | null;
}

const ok = (body: unknown): Answer => ({ status: 200, body });

const kept = new Map<string, Kept[]>();
const keptFor = (token: string): Kept[] => kept.get(token) ?? [];

/** An assistant asks for changes of a course. */
export function askThroughAssistant(
  token: string,
  courseId: string,
  changes: readonly WaitingChange[],
): void {
  const asked = changes.map((change) => ({ courseId, change, state: null }));
  kept.set(token, [...keptFor(token), ...asked]);
}

export const listWaiting = (token: string, courseId: string): Answer =>
  ok({
    changes: keptFor(token)
      .filter((one) => one.courseId === courseId && one.state === null)
      .map(({ change }) => change),
  });

const DETAILS = ['title', 'description', 'objectives', 'category'] as const;

/** The details are changed for real. Of the rest, a page of the mock only hears that it is done. */
function carryOut(course: Course, { kind, shown }: WaitingChange): void {
  if (kind !== 'details' || shown === null) {
    return;
  }
  const sent = DETAILS.filter((field) => shown.after[field] !== undefined);
  Object.assign(course, Object.fromEntries(sent.map((field) => [field, shown.after[field]])));
}

/** The first decision counts, and whoever comes later hears which it was. */
export function decideOnWaiting(
  token: string,
  course: Course,
  changeId: string | undefined,
  decision: string | undefined,
): Answer {
  const found = keptFor(token).find(
    ({ courseId, change }) => courseId === course.id && change.id === changeId,
  );
  if (!found) {
    return failure('not_found');
  }
  if (found.state === null) {
    if (decision === 'apply' && found.change.shown === null) {
      return failure('conflict');
    }
    found.state = decision === 'apply' ? 'applied' : 'discarded';
    if (found.state === 'applied') {
      carryOut(course, found.change);
    }
  }
  return ok({ state: found.state } satisfies DecidedChange);
}
