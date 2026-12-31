import type { FormValues } from '../_form/course-form';

/** Adopt a colleague's changes only where the wizard knows the original value and left it alone. */
export function adoptUntouched(values: FormValues, now: FormValues, before?: FormValues) {
  const next = { ...values };
  let hasOthers = false;
  if (before) {
    for (const field of ['title', 'description', 'objectives', 'category'] as const) {
      if (values[field] === before[field] && values[field] !== now[field]) {
        next[field] = now[field];
        hasOthers = true;
      }
    }
  }
  return { values: next, hasOthers };
}
