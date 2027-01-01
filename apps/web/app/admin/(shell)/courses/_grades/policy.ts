import {
  gradeSettingsOf,
  gradeShares,
  GradeRules,
  GradeWeight,
  PassPercent,
  type ChangeCourseGrades,
  type CourseGradeSettings,
  type CourseGrading,
} from '@open-lms/contracts';

export type SaveResult =
  { kind: 'saved'; grading: CourseGrading } | { kind: 'conflict' | 'failed' };
export type SavePolicy = (courseId: string, change: ChangeCourseGrades) => Promise<SaveResult>;

/** A name with a number, as typed: a category with its weight, or a level with where it starts. */
export interface NamedNumber {
  id: string;
  name: string;
  number: string;
}

export interface Draft {
  enabled: boolean;
  /** As typed, by lesson. */
  weights: Readonly<Record<string, string>>;
  /** The category of each lesson. Left out for one that is in none. */
  places: Readonly<Record<string, string | undefined>>;
  pass: string;
  categories: readonly NamedNumber[];
  levels: readonly NamedNumber[];
}

export const draftOf = (saved: CourseGrading): Draft => {
  const { enabled, lessons, passPercent, categories = [], levels = [] } = saved;
  return {
    enabled,
    weights: Object.fromEntries(lessons.map(({ id, weight }) => [id, String(weight)])),
    places: Object.fromEntries(lessons.map(({ id, categoryId }) => [id, categoryId])),
    pass: passPercent === undefined ? '' : String(passPercent),
    categories: categories.map(({ id, name, weight }) => ({ id, name, number: String(weight) })),
    levels: levels.map(({ name, from }) => ({ id: `from-${from}`, name, number: String(from) })),
  };
};

/** NaN, which no rule allows, for what is not written as a whole number. */
const numberOf = (typed: string | undefined): number => {
  const text = typed?.trim() ?? '';
  return /^\d+$/.test(text) ? Number(text) : Number.NaN;
};

/** The number that was typed, or null for what is no weight. */
export function weightOf(typed: string | undefined): number | null {
  const weight = GradeWeight.safeParse(numberOf(typed));
  return weight.success ? weight.data : null;
}

export type Problem = 'weight' | 'pass' | 'categories' | 'levels' | 'nothing_counts';
export type Checked = { ok: true; settings: CourseGradeSettings } | { ok: false; problem: Problem };

/** A weight that is none yet is 0 for the shares; `checked` refuses it. */
const typedCategories = ({ categories }: Draft) =>
  categories.map(({ id, name, number }) => ({ id, name: name.trim(), weight: numberOf(number) }));
export const categoriesOf = (draft: Draft) =>
  typedCategories(draft).map((one) => ({ ...one, weight: one.weight || 0 }));
const levelsOf = ({ levels }: Draft) =>
  levels.map(({ name, number }) => ({ name: name.trim(), from: numberOf(number) }));

/** The lessons with what was typed, for the shares too. What is no weight counts as none. */
export const lessonsOf = ({ weights, places }: Draft, { lessons }: CourseGrading) =>
  lessons.map(({ id, title }) => ({
    id,
    title,
    weight: weightOf(weights[id]) ?? 0,
    categoryId: places[id],
  }));

function problemOf(draft: Draft, saved: CourseGrading): Problem | null {
  const { weights, pass } = draft;
  const categories = typedCategories(draft);
  if (saved.lessons.some(({ id }) => weightOf(weights[id]) === null)) {
    return 'weight';
  }
  if (!GradeRules.shape.categories.safeParse(categories).success) {
    return 'categories';
  }
  if (!gradeShares(lessonsOf(draft, saved), categories).some((share) => share > 0)) {
    return 'nothing_counts';
  }
  if (pass.trim() !== '' && !PassPercent.safeParse(numberOf(pass)).success) {
    return 'pass';
  }
  return GradeRules.shape.levels.safeParse(levelsOf(draft)).success ? null : 'levels';
}

/** The draft as settings to save, or why it cannot be saved. */
export function checked(draft: Draft, saved: CourseGrading): Checked {
  const { enabled, pass } = draft;
  const problem = enabled ? problemOf(draft, saved) : null;
  if (problem) {
    return { ok: false, problem };
  }
  const settings = gradeSettingsOf({
    enabled,
    lessons: lessonsOf(draft, saved),
    passPercent: pass.trim() === '' ? undefined : numberOf(pass),
    categories: categoriesOf(draft),
    levels: levelsOf(draft),
  });
  return { ok: true, settings };
}

/** Settings that cannot be saved as they stand were not changed by opening the page. */
export function different(saved: CourseGrading, draft: Draft, check: Checked): boolean {
  return check.ok
    ? JSON.stringify(check.settings) !== JSON.stringify(gradeSettingsOf(saved))
    : JSON.stringify(draft) !== JSON.stringify(draftOf(saved));
}

/**
 * The draft with other categories. The first one takes every lesson, and the lessons of one that
 * goes move to the first that is left, so no lesson stops counting unseen.
 */
export function withCategories(draft: Draft, categories: readonly NamedNumber[]): Partial<Draft> {
  const [first] = categories;
  const isThere = new Set(categories.map(({ id }) => id));
  const isNew = draft.categories.length === 0;
  const placeOf = (place: string | undefined) => {
    const isLeft = place === undefined ? !isNew : isThere.has(place);
    return isLeft ? place : first?.id;
  };
  const places = Object.keys(draft.weights).map((id) => [id, placeOf(draft.places[id])]);
  return { categories, places: first ? Object.fromEntries(places) : {} };
}

const counted = (count: number, one: string, many: string): string[] =>
  count === 0 ? [] : [`${count} ${count === 1 ? one : many}`];

/** What the extra parts hold, in a line: "Pass at 70%, 2 categories". Null when they are empty. */
export function extrasText({ pass, categories, levels }: Draft): string | null {
  const parts = [
    ...(pass.trim() === '' ? [] : [`Pass at ${pass.trim()}%`]),
    ...counted(categories.length, 'category', 'categories'),
    ...counted(levels.length, 'level', 'levels'),
  ];
  return parts.length === 0 ? null : parts.join(', ');
}

/** What was read anew, but for what the author changed: that stays as it was typed. */
const newest = <T>(typed: T, before: T, now: T): T =>
  typed === undefined || JSON.stringify(typed) === JSON.stringify(before) ? now : typed;

/** The draft with what was read anew. What the author typed since `saved` stays as it is. */
export function broughtUpToDate(draft: Draft, saved: CourseGrading, fresh: CourseGrading): Draft {
  const before = draftOf(saved);
  const now = draftOf(fresh);
  const categories = newest(draft.categories, before.categories, now.categories);
  const isThere = new Set(categories.map(({ id }) => id));
  const placeOf = (id: string) => {
    const place = newest(draft.places[id], before.places[id], now.places[id]);
    return place !== undefined && isThere.has(place) ? place : undefined;
  };
  const ids = Object.keys(now.weights);
  return {
    enabled: newest(draft.enabled, before.enabled, now.enabled),
    weights: Object.fromEntries(
      ids.map((id) => [id, newest(draft.weights[id], before.weights[id], now.weights[id]) ?? '']),
    ),
    places: Object.fromEntries(ids.map((id) => [id, placeOf(id)])),
    pass: newest(draft.pass, before.pass, now.pass),
    categories,
    levels: newest(draft.levels, before.levels, now.levels),
  };
}
