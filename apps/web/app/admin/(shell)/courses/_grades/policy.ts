import {
  GradeWeight,
  type ChangeCourseGrades,
  type CourseGradeSettings,
  type CourseGrading,
} from '@open-lms/contracts';

export type SaveResult =
  { kind: 'saved'; grading: CourseGrading } | { kind: 'conflict' | 'failed' };
export type SavePolicy = (courseId: string, change: ChangeCourseGrades) => Promise<SaveResult>;

export interface Draft {
  enabled: boolean;
  /** As typed, by lesson. */
  weights: Readonly<Record<string, string>>;
}

export const draftOf = ({ enabled, lessons }: CourseGrading): Draft => ({
  enabled,
  weights: Object.fromEntries(lessons.map(({ id, weight }) => [id, String(weight)])),
});

/** The number that was typed, or null for what is no weight. */
export function weightOf(typed: string | undefined): number | null {
  const text = typed?.trim() ?? '';
  const weight = GradeWeight.safeParse(/^\d+$/.test(text) ? Number(text) : null);
  return weight.success ? weight.data : null;
}

/** What is saved now, as the API is told that the author saw it. */
export const settingsOf = ({ enabled, lessons }: CourseGrading): CourseGradeSettings =>
  enabled
    ? { enabled, weights: lessons.map(({ id, weight }) => ({ itemId: id, weight })) }
    : { enabled };

export type Checked =
  { ok: true; settings: CourseGradeSettings } | { ok: false; problem: 'weight' | 'nothing_counts' };

/** The draft as settings to save, or why it cannot be saved. */
export function checked({ enabled, weights }: Draft, { lessons }: CourseGrading): Checked {
  if (!enabled) {
    return { ok: true, settings: { enabled } };
  }
  const rows = lessons.map(({ id }) => ({ itemId: id, weight: weightOf(weights[id]) }));
  const known = rows.flatMap(({ itemId, weight }) => (weight === null ? [] : { itemId, weight }));
  if (known.length < rows.length) {
    return { ok: false, problem: 'weight' };
  }
  return known.some(({ weight }) => weight > 0)
    ? { ok: true, settings: { enabled, weights: known } }
    : { ok: false, problem: 'nothing_counts' };
}

/** The draft with what was read anew. What the author typed since `saved` stays as it is. */
export function broughtUpToDate(draft: Draft, saved: CourseGrading, fresh: CourseGrading): Draft {
  const before = draftOf(saved);
  const now = draftOf(fresh);
  const weights = Object.entries(now.weights).map(([id, weight]) => {
    const typed = draft.weights[id];
    return [id, typed === undefined || typed === before.weights[id] ? weight : typed];
  });
  return {
    enabled: draft.enabled === before.enabled ? now.enabled : draft.enabled,
    weights: Object.fromEntries(weights),
  };
}

export function different(saved: CourseGrading, { enabled, weights }: Draft): boolean {
  return (
    saved.enabled !== enabled ||
    (enabled && saved.lessons.some(({ id, weight }) => weightOf(weights[id]) !== weight))
  );
}
