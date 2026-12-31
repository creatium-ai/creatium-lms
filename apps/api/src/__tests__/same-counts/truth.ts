import { type LearnerStatus, type MyCourse } from '@open-lms/contracts';

// One company, and what is right to say of everyone in it. Every place is held against this.

/** `South Desk` is a team below South. Rey is in no team, and Bea is in two. */
export const TEAMS = {
  Nia: ['North'],
  Bea: ['North', 'South'],
  Fin: ['North'],
  Ivo: ['North'],
  Edi: ['North'],
  Pat: ['North'],
  Rem: ['North'],
  Bak: ['South'],
  Dea: ['North'],
  Mar: ['South'],
  Una: ['South'],
  Lat: ['South Desk'],
  Ola: ['South'],
  Rul: ['South'],
  Aft: ['South'],
  Tak: ['South'],
  Rex: ['South'],
  Dee: ['South'],
  Rey: [],
} as const satisfies Record<string, readonly string[]>;
export type Who = keyof typeof TEAMS;
export const EVERYONE = Object.keys(TEAMS) as Who[];

export const DEACTIVATED: readonly Who[] = ['Dea', 'Dee'];
/** The group whose rule gives Safety, with a due date that has passed. */
export const GROUP: readonly Who[] = ['Rul', 'Fin'];

/** Whether each course is published. */
export const COURSES = {
  Basics: true,
  Safety: true,
  Quiz: true,
  Tool: true,
  'Brought back': true,
  'Made hidden': false,
} as const;
export type CourseName = keyof typeof COURSES;

type FileStatus = 'Not started' | 'In progress' | 'Finished' | 'Removed' | 'Deactivated';

export interface Truth {
  who: Who;
  course: CourseName;
  /** What a file says of them. */
  says: FileStatus;
  /** `earlier`: marked for a day in the 30 days before the last 30. */
  done?: 'now' | 'earlier';
  late?: true;
  /** Their day comes within the two weeks that count as soon. */
  soon?: true;
  /** They opened it themselves. */
  opened?: true;
  /** The figure of their own that counts it. Left out when they do not see the course. */
  own?: NonNullable<MyCourse['countedAs']>;
}

const [start, half, done, ended] = ['not_started', 'in_progress', 'completed', 'ended'] as const;

export const TRUTH: readonly Truth[] = [
  // Not begun, and due in some days.
  { who: 'Nia', course: 'Safety', says: 'Not started', soon: true, own: start },
  { who: 'Bea', course: 'Safety', says: 'In progress', opened: true, own: half },
  // Finished, and opened again after it. The rule's date that passed is theirs, too.
  { who: 'Fin', course: 'Safety', says: 'Finished', done: 'now', opened: true, own: done },
  // Marked by hand; marked and undone; marked, then finished, then undone.
  { who: 'Mar', course: 'Safety', says: 'Finished', done: 'earlier', own: done },
  { who: 'Una', course: 'Safety', says: 'Not started', own: start },
  { who: 'Ivo', course: 'Safety', says: 'Finished', done: 'now', opened: true, own: done },
  { who: 'Lat', course: 'Safety', says: 'Not started', late: true, own: start },
  // Access ended: late in the lists for admins all the same (docs/course-due-dates.md).
  { who: 'Ola', course: 'Safety', says: 'In progress', late: true, opened: true, own: ended },
  { who: 'Edi', course: 'Safety', says: 'Not started', own: ended },
  // Given by the group's rule, by a path, and after another course.
  { who: 'Rul', course: 'Safety', says: 'Not started', late: true, own: start },
  // Late on the path, whose days are its own, and not in the course.
  { who: 'Pat', course: 'Safety', says: 'Not started', own: start },
  { who: 'Aft', course: 'Basics', says: 'Finished', done: 'now', opened: true, own: done },
  { who: 'Aft', course: 'Safety', says: 'Not started', own: start },
  // The mark that gave them the next course was undone, and took that course away.
  { who: 'Tak', course: 'Basics', says: 'Not started', own: start },
  { who: 'Tak', course: 'Safety', says: 'Removed' },
  { who: 'Rem', course: 'Safety', says: 'Removed', done: 'now', opened: true },
  { who: 'Rex', course: 'Safety', says: 'Removed' },
  // Finished, removed, and given it again.
  { who: 'Bak', course: 'Safety', says: 'Finished', done: 'now', opened: true, own: done },
  { who: 'Dea', course: 'Safety', says: 'Deactivated', done: 'now', opened: true },
  { who: 'Dee', course: 'Safety', says: 'Deactivated' },
  // Passed a package, then failed a second round of it.
  { who: 'Rey', course: 'Quiz', says: 'Finished', done: 'now', opened: true, own: done },
  { who: 'Bea', course: 'Tool', says: 'Finished', done: 'now', opened: true, own: done },
  { who: 'Nia', course: 'Brought back', says: 'Not started', own: start },
  // Unpublished: its learner sees it only when they completed it, and nobody is late in it.
  { who: 'Nia', course: 'Made hidden', says: 'Not started' },
  { who: 'Fin', course: 'Made hidden', says: 'Finished', done: 'now', opened: true, own: done },
];

/** They have the course now: they were not taken out of it. */
export const isHeld = ({ says }: Truth): boolean => says !== 'Removed';

/** The teams that are, or are below, the one asked for. */
const WITHIN: Record<string, readonly string[]> = {
  North: ['North'],
  South: ['South', 'South Desk'],
  'South Desk': ['South Desk'],
};
export const TEAM_NAMES = Object.keys(WITHIN);

/** The rows about the people of one team and those below it, or about everyone. */
export const rowsIn = (team?: string): Truth[] =>
  TRUTH.filter(
    ({ who }) => team === undefined || TEAMS[who].some((own) => WITHIN[team].includes(own)),
  );

/** docs/analytics.md: a count leaves out who was removed, and who is deactivated. */
const counts = (row: Truth): boolean => isHeld(row) && !DEACTIVATED.includes(row.who);

export const countOf = (rows: readonly Truth[]) => {
  const counted = rows.filter(counts);
  return { learners: counted.length, completed: counted.filter((row) => row.done).length };
};

/** Those of published courses: what the completion rate is of. */
export const inPublished = (rows: readonly Truth[]): Truth[] =>
  rows.filter(({ course }) => COURSES[course]);

/** A list has people who are deactivated, too; only the one with everybody has the removed. */
export const LISTED: Record<LearnerStatus, (row: Truth) => boolean> = {
  all: () => true,
  finished: (row) => isHeld(row) && row.done !== undefined,
  late: (row) => row.late === true,
  not_finished: (row) => isHeld(row) && row.done === undefined,
  not_started: (row) => isHeld(row) && row.done === undefined && !row.opened,
};
export const STATUSES = Object.keys(LISTED) as LearnerStatus[];

export const isOf =
  (course: CourseName) =>
  (row: Truth): boolean =>
    row.course === course;
