import type { FieldErrors, FormCheck } from '../_form/course-form';

/** The errors on screen that the same check still finds in what is typed now. */
export function stillWrong(shown: FieldErrors, check: FormCheck): FieldErrors {
  if (check.ok) {
    return {};
  }
  const wrong = check.errors;
  const kept = Object.entries(shown).filter(([field]) => field in wrong);
  // It names a line, which moves while the text is put right.
  const { objectives } = shown.objectives ? wrong : {};
  return { ...Object.fromEntries(kept), ...(objectives ? { objectives } : {}) };
}
