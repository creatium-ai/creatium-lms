import type {
  GiveCoursesCheckBody,
  GiveCoursesCheckResponse,
  GiveCoursesResponse,
} from '@open-lms/contracts';
import { unlessOld } from '../../../../_update/old-page';
import { countChoiceAction, saveChoiceAction } from './actions';
import { GIVE_COPY as C, problemText } from './copy';

type Step =
  | { kind: 'choose' }
  | { kind: 'preview'; counts: GiveCoursesCheckResponse; dueAt: string | null }
  | { kind: 'saved'; saved: GiveCoursesResponse };

/** Where the window is, and what it says of the last try. */
export interface At {
  step: Step;
  says: { tone: 'warning' | 'info'; text: string } | null;
  /** The count may not hold any more, so it is made again before anything is saved. */
  stale: boolean;
}
export const START: At = { step: { kind: 'choose' }, says: null, stale: false };

const LOST = { kind: 'unreachable' } as const;
const warned = (at: At, text: string): At => ({
  ...at,
  stale: true,
  says: { tone: 'warning', text },
});

const dueAtOf = ({ due }: GiveCoursesCheckBody): string | null =>
  due?.kind === 'fixed' ? due.at : null;

/** Counts what the choice comes to. A page from before an update stays as it is. */
export async function counted(
  at: At,
  choice: GiveCoursesCheckBody,
  note: string | null = null,
): Promise<At> {
  const answer = await unlessOld(countChoiceAction(choice), LOST);
  if (answer === null) {
    return at;
  }
  if (answer.kind === 'counted') {
    return {
      step: { kind: 'preview', counts: answer.counts, dueAt: dueAtOf(choice) },
      says: note === null ? null : { tone: 'info', text: note },
      stale: false,
    };
  }
  return warned(at, answer.kind === 'unreachable' ? C.notCounted : problemText(answer));
}

/** Saves exactly what was counted. What changed since is counted again, not saved. */
export async function saved(at: At, choice: GiveCoursesCheckBody): Promise<At> {
  const seen = at.step.kind === 'preview' ? at.step.counts.seen : undefined;
  const answer = await unlessOld(saveChoiceAction({ ...choice, seen }), LOST);
  if (answer === null) {
    return at;
  }
  switch (answer.kind) {
    case 'saved':
      return { ...START, step: { kind: 'saved', saved: answer.saved } };
    case 'changed_since':
      return counted({ ...at, stale: true }, choice, C.changed);
    case 'unreachable':
      return warned(at, C.unsure);
    default:
      return warned(at, problemText(answer));
  }
}
