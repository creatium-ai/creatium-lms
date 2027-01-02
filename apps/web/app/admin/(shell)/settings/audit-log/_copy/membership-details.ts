const KEPT_BY: Readonly<Record<string, string>> = {
  rule: 'an enrollment rule',
  path: 'a learning path',
};

const ANSWERS: Readonly<Record<string, string>> = {
  accept: 'Accepted',
  revise: 'Changes asked',
};

const DAY = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

export const counted = (count: string, one: string, many: string): string =>
  `${count} ${count === '1' ? one : many}`;

const MARKS: Readonly<Record<string, string>> = {
  present: 'Present',
  absent: 'Absent',
  excused: 'Excused',
  none: 'The mark was taken back',
};

const START = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'UTC',
});

const FILE_OF: Readonly<Record<string, string>> = {
  all: 'Everyone, now or before',
  finished: 'Only people who are done',
  late: 'Only people who are overdue',
  not_finished: 'Only people who are not done',
  not_started: 'Only people who have not started',
};

/** The lines about enrolling people and about the people in a group. */
export const MEMBERSHIP_DETAILS: Readonly<Record<string, (value: string[]) => string>> = {
  enrolled: () => 'Being enrolled in that course is enough',
  keptBy: ([keeper = '']) => `Still enrolled by ${KEPT_BY[keeper] ?? keeper}`,
  decision: ([decision = '']) => ANSWERS[decision] ?? decision,
  givenBy: () => 'From a list of another system',
  mark: ([mark = '']) => MARKS[mark] ?? mark,
  startsAt: ([at = '']) => `Starts on ${START.format(new Date(at))} UTC`,
  day: ([day = '']) => `Completed on ${DAY.format(new Date(day))}`,
  added: ([count = '']) => `${counted(count, 'person', 'people')} added`,
  updated: ([count = '']) => `${counted(count, 'person', 'people')} changed`,
  people: ([count = '']) => counted(count, 'person', 'people'),
  enrolments: ([count = '']) => counted(count, 'enrollment', 'enrollments'),
  disconnected: ([count = '']) => `${counted(count, 'person', 'people')} disconnected`,
  members: ([count = '']) => `Had ${counted(count, 'person', 'people')} in it`,
  filter: ([filter = '']) => FILE_OF[filter] ?? `Only: ${filter}`,
  rows: ([count = '']) => `${counted(count, 'person', 'people')} in the file`,
  lines: ([count = '']) => `${counted(count, 'line', 'lines')} in the file`,
  existing: ([count = '']) => `${counted(count, 'person was', 'people were')} already here`,
};

/** Details that only count people. */
export const PEOPLE_COUNTS: readonly string[] = [
  'added',
  'updated',
  'existing',
  'people',
  'disconnected',
  'members',
  'peopleAdded',
  'peopleRemoved',
];
