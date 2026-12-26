import { type EnrolBody, type Enrolment, type OwnDueDate } from '@open-lms/contracts';
import { type AskedDays, type ChangeResult, type EnrolmentRow } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { duePassed, iso, isoOrNull } from './course-shapes.js';

const instant = (at: string | null): Date | null => (at === null ? null : new Date(at));

const dueInstant = (due: OwnDueDate): Date | null => instant(due.kind === 'none' ? null : due.at);

/** The dates a body names, as they are stored. */
export function askedDays({ due, dueWas, endsAt, endsAtWas }: EnrolBody): AskedDays {
  // The contract has the two of the end come together.
  const end =
    endsAt === undefined ? undefined : { at: instant(endsAt), was: instant(endsAtWas ?? null) };
  return { dueAt: due && dueInstant(due), dueWas: dueWas && dueInstant(dueWas), end };
}

export type DatesRefusal = Exclude<
  ChangeResult['status'],
  'changed' | 'not_enrolled' | 'only_by_rule'
>;

const invalid = (path: string, message: string): ApiError =>
  new ApiError('validation_failed', 'Some of the input is not valid', [{ path, message }]);

const REFUSED: Record<Exclude<DatesRefusal, 'due_passed'>, () => ApiError> = {
  end_passed: () => invalid('body.endsAt', 'The day access ends has to be later than now'),
  end_before_due: () => invalid('body.endsAt', 'Access cannot end before the person’s due date'),
  due_after_end: () =>
    invalid('body.due.at', 'This is after the day their access ends. Move Access ends first.'),
  end_moved: () =>
    new ApiError(
      'conflict',
      'When this person’s access ends was changed meanwhile. Look at it again.',
    ),
  due_moved: () =>
    new ApiError('conflict', 'This person’s due date was changed meanwhile. Look at it again.', [
      { path: 'body.dueWas', message: 'This is not their due date any more' },
    ]),
};

export const datesRefused = (status: DatesRefusal): ApiError =>
  status === 'due_passed' ? duePassed() : REFUSED[status]();

export function toEnrolment(enrolment: EnrolmentRow): Enrolment {
  return {
    id: enrolment.id,
    courseId: enrolment.courseId,
    userId: enrolment.userId,
    enrolledAt: iso(enrolment.createdAt),
    completedAt: isoOrNull(enrolment.completedAt),
    removedAt: isoOrNull(enrolment.removedAt),
    byHand: enrolment.byHand,
    ownDueAt: isoOrNull(enrolment.dueAt),
    endsAt: isoOrNull(enrolment.endsAt),
  };
}
