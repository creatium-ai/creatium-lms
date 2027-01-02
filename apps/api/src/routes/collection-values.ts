import { CollectionContent, type CourseContent, shownFields } from '@open-lms/contracts';

/** A form is kept as the JSON of what its author sent, always with the same order of keys. */
export const toCollectionValues = ({ kind: _kind, ...form }: CollectionContent) => ({
  kind: 'collection' as const,
  contentUrl: null,
  completionRule: 'on_result' as const,
  collection: JSON.stringify(form),
});

export const toCollection = (written: string | null | undefined): CollectionContent | null =>
  written
    ? CollectionContent.parse({ ...(JSON.parse(written) as object), kind: 'collection' })
    : null;

/** A form without the fields its author took out. */
export const withShownFields = (form: CollectionContent): CollectionContent => ({
  ...form,
  fields: shownFields(form.fields),
});

/** What a launch says of a lesson: nothing of a field that its author took out. */
export const forLearner = (content: CourseContent | null): CourseContent | null =>
  content?.kind === 'collection' ? withShownFields(content) : content;
