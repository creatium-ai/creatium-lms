import {
  canBeSeen,
  DEFAULT_PASS_PERCENT,
  QuestionSetInput,
  Title,
  type QuestionSetContent,
} from '@open-lms/contracts';
import { changedTo, oneLine, type DraftItem } from '../_modules/draft';
import { SET_ERRORS } from './copy';

/** The lesson as it is typed: a number can be half written. */
export interface SetValues {
  title: string;
  /** Chosen questions, or some of a category for each try. */
  source: 'chosen' | 'category';
  chosen: readonly string[];
  category: string | null;
  count: string;
  passPercent: string;
  /** Null for no limit. */
  tries: number | null;
  showAnswers: boolean;
  /** The course is done without it. */
  optional: boolean;
}

export const SET_FIELDS = ['title', 'chosen', 'category', 'count', 'passPercent'] as const;
export type SetField = (typeof SET_FIELDS)[number];
export type SetErrors = Partial<Record<SetField, string>>;

/** The id of its field on the page. */
export const setFieldId = (name: SetField): string => `question-set-${name}`;

export const EMPTY_SET: SetValues = {
  title: '',
  source: 'chosen',
  chosen: [],
  category: null,
  count: '',
  passPercent: String(DEFAULT_PASS_PERCENT),
  tries: null,
  showAnswers: true,
  optional: false,
};

const settingsOf = (set: QuestionSetContent): Partial<SetValues> => ({
  source: set.category === null ? 'chosen' : 'category',
  chosen: set.questionIds,
  category: set.category,
  count: set.count === null ? '' : String(set.count),
  passPercent: String(set.passPercent),
  tries: set.tries,
  showAnswers: set.showAnswers,
});

export const setValuesOf = ({ title, content, optional }: DraftItem): SetValues => ({
  ...EMPTY_SET,
  title,
  optional: optional ?? false,
  ...(content.kind === 'questions' && settingsOf(content)),
});

const WHOLE = /^\d+$/;
const numberOf = (typed: string): number => (WHOLE.test(typed.trim()) ? Number(typed) : NaN);

/** Only what belongs to the source that is picked. */
const contentOf = ({ source, chosen, category, ...values }: SetValues) => ({
  kind: 'questions',
  ...(source === 'chosen'
    ? { questionIds: [...chosen], category: null, count: null }
    : { questionIds: [], category: category ?? '', count: numberOf(values.count) }),
  passPercent: numberOf(values.passPercent),
  tries: values.tries,
  showAnswers: values.showAnswers,
});

const FIELD_OF: Readonly<Record<string, SetField>> = {
  questionIds: 'chosen',
  category: 'category',
  count: 'count',
  passPercent: 'passPercent',
};

interface Checking {
  values: SetValues;
  /** How many questions the category has now. Null while that is not known. */
  inCategory: number | null;
  /** The lesson as it was, or null for a new one. */
  was: DraftItem | null;
  key: string;
}

type Checked = { ok: true; item: DraftItem } | { ok: false; errors: SetErrors };

const isRightTitle = (title: string, was: DraftItem | null): boolean =>
  Title.safeParse(title).success && (canBeSeen(title) || title === was?.title);

const errorsAt = (fields: readonly SetField[]): SetErrors =>
  Object.fromEntries(fields.map((field) => [field, SET_ERRORS[field]]));

/** A category that was kept is left alone: what it has can come and go. */
const isEmptyCategory = ({ values, inCategory, was }: Checking): boolean =>
  values.source === 'category' &&
  inCategory === 0 &&
  (was?.content.kind !== 'questions' || was.content.category !== values.category);

/** The lesson as typed, or what is missing. */
export function checkSet(checking: Checking): Checked {
  const { values, was, key } = checking;
  const title = oneLine(values.title);
  const content = QuestionSetInput.safeParse(contentOf(values));
  const wrong: SetField[] = [
    ...(isRightTitle(title, was) ? [] : (['title'] as const)),
    ...(isEmptyCategory(checking) ? (['category'] as const) : []),
    ...(content.error?.issues ?? []).flatMap(({ path }) => FIELD_OF[String(path[0])] ?? []),
  ];
  if (!content.success || wrong.length > 0) {
    return { ok: false, errors: errorsAt(wrong) };
  }
  const description = was?.description ?? null;
  const typed = { optional: values.optional, title, description, content: content.data };
  const item = was ? changedTo(was, typed) : { key, id: null, started: false, ...typed };
  return { ok: true, item };
}
