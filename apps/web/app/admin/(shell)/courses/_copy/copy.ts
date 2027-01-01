export const COPY_COURSE = {
  action: 'Copy course',
  /** The API has no such answer now. A newer one may. */
  refused: 'This course could not be copied. Reload to see it as it is now.',
  deleted: 'The copy made just before has been deleted. Press Copy course again to make a new one.',
  /** After the note on a copy that has any. */
  sameDays: 'Lessons that open on a set day open on that same day here.',
  /** After the note on a copied coach or roleplay: that decision is made for each one. */
  readsNothing: 'It may not read anything about a learner until you allow it.',
} as const;
