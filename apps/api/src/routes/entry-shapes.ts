import {
  checkAnswers,
  type CollectionEntry,
  type CourseEntry,
  type EntryAnswers,
  type ShownAnswer,
  shownFields,
} from '@open-lms/contracts';
import { type CheckAnswers, type FoundEntry } from '@open-lms/db';
import { iso } from './course-shapes.js';

/** Holds what was sent against the form as it is when it is kept. */
export const checkedWith =
  (answers: EntryAnswers): CheckAnswers =>
  (fields) => {
    const checked = checkAnswers(fields, answers);
    return checked.ok ? checked.answers : null;
  };

/** In the order of the form, without the fields that were taken out. */
function answersOf({ entry, form }: FoundEntry): ShownAnswer[] {
  const given = new Map(entry.answers.map(({ fieldId, value }) => [fieldId, value]));
  return shownFields(form.fields).flatMap(({ id, label, type }) => {
    const value = given.get(id);
    return value === undefined ? [] : [{ fieldId: id, label, type, value }];
  });
}

const toEntry = (found: FoundEntry) => ({
  id: found.entry.id,
  person: found.writer.name,
  answers: answersOf(found),
  addedAt: iso(found.entry.createdAt),
  changedAt: iso(found.entry.updatedAt),
  ...(found.entry.approvedAt === null && { waiting: true as const }),
});

/** Said only where it is news: in a collection that everyone reads. */
const staysPrivate = ({ entry, form }: FoundEntry) =>
  entry.onlyAuthors && form.seenBy === 'everyone' ? { onlyAuthors: true as const } : {};

/** Only where others read entries at all. What is for the authors alone says more than this. */
const staysInGroup = ({ entry, form }: FoundEntry) =>
  entry.ownGroup && !entry.onlyAuthors && form.seenBy === 'everyone'
    ? { ownGroup: true as const }
    : {};

export const toMyEntry = (found: FoundEntry, userId: string): CollectionEntry => ({
  ...toEntry(found),
  ...(found.writer.id === userId && { mine: true as const, ...staysInGroup(found) }),
  ...staysPrivate(found),
});

export const toCourseEntry = (found: FoundEntry): CourseEntry => ({
  ...toEntry(found),
  ...staysPrivate(found),
  lesson: found.lesson,
});
