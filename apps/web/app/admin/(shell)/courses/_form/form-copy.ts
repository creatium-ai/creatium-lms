/** The fields of the course form, in the order they are shown. */
export const FIELDS = [
  'title',
  'description',
  'objectives',
  'category',
  'url',
  'length',
  'percent',
] as const;
export type Field = (typeof FIELDS)[number];

export const FIELD_ERRORS = {
  title: 'Give the course a name of up to 200 characters, on one line.',
  titleNeeded: 'Give the course a name.',
  description: 'Keep the description to 5,000 characters or fewer.',
  objectives: 'There are more than 8 lines. Keep the 8 that matter most.',
  category: 'Keep the category to 60 characters or fewer, on one line.',
  url: 'Give a full address that starts with https:// or http://, without a name or password.',
  urlTooLong: 'This address is too long. Use one of up to 2,048 characters.',
  length: 'Give the length in whole minutes and seconds, up to 24 hours.',
  lengthNeeded: 'A published video needs its length. Give it in minutes and seconds.',
  percent: 'Give a whole number from 1 to 100.',
} as const;

/** Said about one line, counted as it is typed. */
export const objectiveError = (line: number): string =>
  `Line ${line} is too long. Keep each line to 160 characters or fewer.`;

export const FORM_COPY = {
  inOrder: 'Lessons open in order',
  inOrderHint:
    'Learners finish required lessons in order. A package can require an optional lesson first.',
  title: 'Course name',
  titleExample: 'Handling price objections',
  description: 'Description',
  descriptionExample: 'What this course is about, in a sentence or two',
  descriptionHint: 'Optional. Learners see it before they open the course.',
  objectives: 'What will people learn?',
  objectivesExample: 'Answer a price objection calmly\nAgree on the next step',
  objectivesHint: 'Optional. One per line, up to 8.',
  category: 'Category',
  categoryHint: 'Optional. Use a path like Sales / North for a subcategory.',
  newCategory: '+ New category',
  newCategoryName: 'New category',
  addCategory: 'Add',
  url: 'Address',
  linkHint: 'The page or PDF people open. It opens in a new tab.',
  videoHint: 'The video file people watch in the LMS.',
  fileHint:
    'This course plays an uploaded file. Leave this empty to keep it. An address given here replaces the file.',
  kind: 'What is it?',
  link: 'A page or PDF',
  video: 'A video',
  rule: 'When is it done?',
  onConfirm: 'When the learner says they have finished',
  onOpen: 'As soon as the learner opens it',
  length: 'Length',
  lengthHint: 'Needed before you publish. Watch time is measured against it.',
  minutes: 'Minutes',
  seconds: 'Seconds',
  percent: 'Done when they have watched (%)',
  percentHint: 'Of the length. 90 leaves room for the closing credits.',
  mixed:
    'This address starts with http://, so a browser may refuse to play it here. Use https:// if you can.',
} as const;

/** Said when someone else saved a field first that was changed here too. */
export const MEANWHILE_COPY = {
  isNow: (label: string, theirs: string): string => `${label} is now ${theirs}.`,
  picture: 'Cover picture',
  different: 'different',
  keep: 'Keep their picture',
  detailsSaved: 'Your other changes are saved, but not the picture.',
  decide: 'Yours is still in the form. Save again to replace theirs.',
  changedSince: 'This course was changed after you opened it, so nothing was saved.',
  decideSince: 'What you chose is still in the form. Save again to replace what is there now.',
  others: 'Their other changes are in the form too.',
  notRead: 'Save again in a moment. What you typed stays here.',
} as const;

/** Said of a new course that is not as the form sent it. Who changed it is not known. */
export const SINCE_ADDED_COPY = {
  ...MEANWHILE_COPY,
  said: 'This course was changed since it was added, so nothing was saved.',
  decide: 'What you typed is still in the form. Send it again to replace what is there.',
  others: 'The other changes are in the form too.',
} as const;
