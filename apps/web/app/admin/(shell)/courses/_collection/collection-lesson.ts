import {
  canBeSeen,
  EntryField,
  Title,
  type CollectionContent,
  type EntriesSeenBy,
  type EntryFieldType,
  type ShownLessonGroups,
} from '@open-lms/contracts';
import { newId } from '../../../../_ui/new-id';
import { textsOf } from '../_feedback/options';
import { changedTo, oneLine, type DraftItem } from '../_modules/draft';
import { COLLECTION_ERRORS as E } from './collection-copy';

/** A field while it is made. */
export interface DraftField {
  id: string;
  label: string;
  type: EntryFieldType;
  required: boolean;
  /** One choice on each line. Kept while the field is of another kind. */
  options: string;
  /** It was in the lesson before, so there can be answers in it. */
  isSaved: boolean;
  isRemoved: boolean;
}

export interface CollectionValues {
  title: string;
  about: string;
  fields: readonly DraftField[];
  seenBy: EntriesSeenBy;
  /** Left out where everybody is together. */
  groups?: ShownLessonGroups;
  approval: boolean;
  entriesNeeded: number;
  /** The course is done without it. */
  optional: boolean;
}

export interface FieldErrors {
  label?: string;
  options?: string;
}
export interface CollectionErrors {
  title?: string;
  /** By the id of the field. */
  fields: Readonly<Record<string, FieldErrors>>;
}

export const NO_ERRORS: CollectionErrors = { fields: {} };

export const newField = (): DraftField => ({
  id: newId(),
  label: '',
  type: 'short_text',
  required: false,
  options: '',
  isSaved: false,
  isRemoved: false,
});

export const emptyCollection = (): CollectionValues => ({
  title: '',
  about: '',
  fields: [{ ...newField(), required: true }],
  seenBy: 'everyone',
  approval: false,
  entriesNeeded: 1,
  optional: false,
});

const draftField = ({ options, hidden, ...field }: EntryField, isSaved: boolean): DraftField => ({
  ...field,
  options: options?.join('\n') ?? '',
  isSaved,
  isRemoved: hidden === true,
});

export function collectionValuesOf(item: DraftItem): CollectionValues {
  const { title, description, content, optional = false } = item;
  const about = description ?? '';
  if (content.kind !== 'collection') {
    return { ...emptyCollection(), title, about, optional };
  }
  const { fields, ...settings } = content;
  const drafts = fields.map((field) => draftField(field, item.id !== null));
  return { ...settings, title, about, fields: drafts, optional };
}

export const shownOf = (fields: readonly DraftField[]): DraftField[] =>
  fields.filter(({ isRemoved }) => !isRemoved);

/** Takes a field out. One that can have answers stays in the form, out of sight. */
export const without = (fields: readonly DraftField[], id: string): DraftField[] =>
  fields.flatMap((field) => {
    if (field.id !== id) {
      return [field];
    }
    return field.isSaved ? [{ ...field, isRemoved: true }] : [];
  });

/** Comes back at the end of the form, where it is easy to find. */
export const withBack = (fields: readonly DraftField[], id: string): DraftField[] => [
  ...fields.filter((field) => field.id !== id),
  ...fields.filter((field) => field.id === id).map((field) => ({ ...field, isRemoved: false })),
];

/** One place up among the fields that are shown. */
export function movedUp(fields: readonly DraftField[], id: string): DraftField[] {
  const shown = shownOf(fields);
  const at = shown.findIndex((field) => field.id === id);
  const [one, before] = [shown[at], shown[at - 1]];
  if (!one || !before) {
    return [...fields];
  }
  const swap = new Map([
    [one.id, before],
    [before.id, one],
  ]);
  return fields.map((field) => swap.get(field.id) ?? field);
}

function checkField(field: DraftField) {
  const { id, label, type, required, options, isRemoved } = field;
  const checked = EntryField.safeParse({
    id,
    label: oneLine(label),
    type,
    required,
    ...(type === 'choice' && { options: textsOf(options) }),
    ...(isRemoved && { hidden: true }),
  });
  if (checked.success) {
    return { field: checked.data };
  }
  const wrong = new Set(checked.error.issues.map(({ path }) => path[0]));
  return {
    errors: {
      ...(wrong.has('label') && { label: E.label }),
      ...(wrong.has('options') && { options: E.options }),
    },
  };
}

/**
 * A removed field is not on the screen, so nothing is asked about it: it stays as it was before it
 * was typed in.
 */
const asSaved = (field: DraftField, was: DraftItem | null): EntryField | undefined => {
  const saved =
    was?.content.kind === 'collection'
      ? was.content.fields.find(({ id }) => id === field.id)
      : undefined;
  return saved && { ...saved, hidden: true };
};

interface Checking {
  values: CollectionValues;
  /** The lesson as it was, or null for a new one. */
  was: DraftItem | null;
  key: string;
}
type Checked = { ok: true; item: DraftItem } | { ok: false; errors: CollectionErrors };

const isRightTitle = (title: string, was: DraftItem | null): boolean =>
  Title.safeParse(title).success && (canBeSeen(title) || title === was?.title);

function checkFields(fields: readonly DraftField[], was: DraftItem | null) {
  const good: EntryField[] = [];
  const errors: Record<string, FieldErrors> = {};
  for (const draft of fields) {
    const checked = checkField(draft);
    const field = draft.isRemoved ? asSaved(draft, was) : checked.field;
    if (field) {
      good.push(field);
    } else if (checked.errors && !draft.isRemoved) {
      errors[draft.id] = checked.errors;
    }
  }
  return { good, errors };
}

/** The lesson as typed, or what is missing. */
export function checkCollection({ values, was, key }: Checking): Checked {
  const title = oneLine(values.title);
  const isTitled = isRightTitle(title, was);
  const { good, errors } = checkFields(values.fields, was);
  if (!isTitled || Object.keys(errors).length > 0) {
    return { ok: false, errors: { ...(!isTitled && { title: E.title }), fields: errors } };
  }
  const { seenBy, groups, approval, entriesNeeded, optional } = values;
  const content: CollectionContent = {
    kind: 'collection',
    fields: good,
    seenBy,
    approval,
    entriesNeeded,
    ...(groups && { groups }),
  };
  const typed = { optional, title, description: oneLine(values.about) || null, content };
  const item = was ? changedTo(was, typed) : { key, id: null, started: false, ...typed };
  return { ok: true, item };
}
