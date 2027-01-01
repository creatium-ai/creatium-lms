export const COPY_COURSE = {
  action: 'Copy course',
  /** The API has no such answer now. A newer one may. */
  refused: 'This course could not be copied. Reload to see it as it is now.',
  deleted: 'The copy made just before has been deleted. Try again to make a new one.',
  /** After the note on a copy that has any. */
  sameDays: 'Lessons that open on a set day open on that same day here.',
  /** After the note on a copy that is in a category: publishing it can give it to people. */
  inCategory: (category: string): string =>
    `It is in the category “${category}”. If that category is assigned to people, they get this course once you publish it.`,
  /** After the note on a copied coach or roleplay: that decision is made for each one. */
  readsNothing: 'It may not read anything about a learner until you allow it.',
} as const;

/** Running a course once more, for other people. */
export const START_AGAIN = {
  action: 'Start again with new people',
  title: 'Start again with new people?',
  body: 'You get a fresh copy of this course, as a draft with nobody in it and no category. This course stays as it is: its people, scores and certificates are kept for your reports.',
  endJoining: 'Stop people from joining this course',
  endJoiningAbout:
    'They can no longer enroll themselves, not even with a code, and open requests end. Everyone in it keeps it.',
  confirm: 'Start again',
  again:
    'This is the course for your new people. It is a draft, and nobody is enrolled. Give it a name of its own before you publish it.',
  /** After the note on the copy. */
  noCategory:
    'It has no category, because one that is assigned to people would give them this course too.',
  /** The copy is there, and the rest of what was asked is not done. */
  offered:
    'This is the course for your new people. People can still join the first one, because that could not be changed. Open the first course and turn it off in Details.',
} as const;
