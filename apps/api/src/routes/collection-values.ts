import {
  CollectionContent,
  type CollectionInput,
  type CourseContent,
  type LessonGroups,
  shownFields,
  type ShownLessonGroups,
} from '@open-lms/contracts';
import { type ItemGroups } from '@open-lms/db';

/** How groups do a lesson, in columns. Nothing of it was sent: it stays as it is. */
function toGroupValues(groups: LessonGroups | null | undefined): ItemGroups {
  return groups === undefined
    ? {}
    : { groupMode: groups?.mode ?? null, groupSetId: groups?.setId ?? null };
}

/** The same as an author reads it. Left out where everybody is together. */
export const toLessonGroups = ({
  groupMode,
  groupSetId,
}: ItemGroups): { groups?: ShownLessonGroups } =>
  groupMode ? { groups: { mode: groupMode, setId: groupSetId ?? null } } : {};

/** A form is kept as the JSON of what its author sent, always with the same order of keys. */
export const toCollectionValues = ({ kind: _kind, groups, ...form }: CollectionInput) => ({
  kind: 'collection' as const,
  contentUrl: null,
  completionRule: 'on_result' as const,
  collection: JSON.stringify(form),
  ...toGroupValues(groups),
});

export const toCollection = (written: string | null | undefined): CollectionContent | null =>
  written
    ? CollectionContent.parse({ ...(JSON.parse(written) as object), kind: 'collection' })
    : null;

/** A form without the fields its author took out, and without what is only for its author. */
export const withShownFields = ({ groups: _groups, ...form }: CollectionContent) => ({
  ...form,
  fields: shownFields(form.fields),
});

/** What a launch says of a lesson: nothing of a field that its author took out. */
export const forLearner = (content: CourseContent | null): CourseContent | null =>
  content?.kind === 'collection' ? withShownFields(content) : content;
