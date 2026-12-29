import type { Failure } from '../_actions/outcome';
import type { FormValues } from '../_form/course-form';

/** Advance only fields edited here. Other authors' unrelated changes must stay untouched. */
export function nextBaseline(before: FormValues, typed: FormValues, failure: Failure) {
  if (failure.kind === 'category_moved') {
    return { ...before, category: failure.category };
  }
  if (failure.kind !== 'changed_meanwhile' || !failure.now) {
    return undefined;
  }
  const next = { ...before };
  for (const key of ['title', 'description', 'objectives', 'category'] as const) {
    if (typed[key] !== before[key]) {
      next[key] = failure.now.initial[key];
    }
  }
  return next;
}
