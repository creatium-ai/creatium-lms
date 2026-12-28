interface Row {
  id: string;
  [name: string]: unknown;
}
type List = Row & { items: Row[] };
/** What one reader is answered at an address, or nothing where they may not read. */
type Read = (path: string) => List | undefined;

/** A number that one answer says, and how many rows another one has. */
type Counted = [what: string, says: unknown, rows: number | undefined];

const of = (list: Row[], name: string, value: unknown) =>
  list.filter((row) => row[name] === value).length;
const sum = (list: Row[], name: string) =>
  list.reduce((total, row) => total + Number(row[name]), 0);
/** Whom the counts are of: nobody removed, and nobody deactivated. */
const current = (list: List | undefined): Row[] | undefined =>
  list?.items.filter((row) => row.removedAt === null && row.status !== 'deactivated');
const finished = (list: Row[] | undefined) =>
  list?.filter(({ completedAt }) => completedAt !== null).length;

const groups = (read: Read): Counted[] =>
  (read('/groups')?.items ?? []).map(({ id, name, memberCount }) => [
    `members of ${String(name)}`,
    memberCount,
    read(`/groups/${id}/members`)?.items.length,
  ]);

const units = (read: Read): Counted[] =>
  (read('/org-units')?.items ?? []).flatMap(({ id }) =>
    [id, ...(read(`/org-units?parentId=${id}`)?.items ?? []).map((under) => under.id)].flatMap(
      (unit): Counted[] => {
        const { name, memberCount, childCount } = read(`/org-units/${unit}`) ?? { name: unit };
        const under = read(`/org-units?parentId=${unit}`)?.items.length;
        return [
          [
            `people in ${String(name)}`,
            memberCount,
            read(`/org-units/${unit}/members`)?.items.length,
          ],
          [`teams in ${String(name)}`, childCount, under],
        ];
      },
    ),
  );

const categories = (read: Read): Counted[] =>
  (read('/course-categories')?.items ?? []).map(({ category, count }) => [
    `courses in ${String(category)}`,
    count,
    of(read('/courses')?.items ?? [], 'category', category),
  ]);

const paths = (read: Read): Counted[] => [
  ...(read('/learning-paths')?.items ?? []).map(({ id, title, courseCount }): Counted => {
    const courses = read(`/learning-paths/${id}`)?.courses as Row[] | undefined;
    return [`courses of ${String(title)}`, courseCount, courses?.length];
  }),
  ...(read('/progress/learning-paths')?.items ?? []).map(({ id, title }): Counted => {
    const about = `/progress/learning-paths/${id}`;
    const learners = read(`${about}/learners`)?.items.length;
    return [`learners of ${String(title)}`, read(about)?.learners, learners];
  }),
];

const courses = (read: Read): Counted[] =>
  (read('/progress/courses')?.items ?? []).flatMap(({ id, title, learners, completed }) => {
    const people = current(read(`/progress/courses/${id}/learners`));
    return [
      [`learners of ${String(title)}`, learners, people?.length],
      [`finished ${String(title)}`, completed, finished(people)],
    ];
  });

const people = (read: Read): Counted[] =>
  (read('/people')?.items ?? []).flatMap(({ id, displayName, email, learning }) => {
    const { given, done } = learning as { given: number; done: number };
    const theirs = current(read(`/progress/people/${id}/courses`))?.filter(
      ({ course }) => (course as Row).published === true,
    );
    const name = String(displayName ?? email);
    return [
      [`courses of ${name}`, given, theirs?.length],
      [`finished by ${name}`, done, finished(theirs)],
    ];
  });

const STATUSES = ['active', 'invited', 'deactivated'];

function totals(read: Read): Counted[] {
  const all = read('/people')?.items ?? [];
  const figures = (read('/admin/overview')?.people as { figures?: Row } | null)?.figures;
  const summary = read('/progress/summary')?.figures as { completion: Row } | undefined;
  const published = (read('/progress/courses')?.items ?? []).filter((row) => row.published);
  return [
    ...(figures ? STATUSES.map((is): Counted => [is, figures[is], of(all, 'status', is)]) : []),
    ...(summary
      ? ([
          ['enrollments', summary.completion.enrolments, sum(published, 'learners')],
          ['completed', summary.completion.completed, sum(published, 'completed')],
        ] satisfies Counted[])
      : []),
  ];
}

function mine(read: Read): Counted[] {
  const all = read('/me/courses')?.items ?? [];
  const divided = all.filter(({ itemCounts }) => itemCounts !== undefined);
  const lessons = divided.map(({ course, itemCounts }): Counted => {
    const { id, title } = course as Row;
    const modules = read(`/me/courses/${id}/outline`)?.modules as List[] | undefined;
    const inIt = modules?.reduce((total, { items }) => total + items.length, 0);
    return [`lessons of ${String(title)}`, (itemCounts as Row).total, inIt];
  });
  return [['my courses', read('/me/progress')?.total, all.length], ...lessons];
}

const COUNTS = [groups, units, categories, paths, courses, people, totals, mine];

/** Each number that is not how many rows there are. */
export function wrongCounts(read: Read): string[] {
  return (
    COUNTS.flatMap((counts) => counts(read))
      // A list that was not asked for, or that they may not read, counts nothing.
      .filter(([, says, rows]) => rows !== undefined && says !== rows)
      .map(([what, says, rows]) => `${what}: says ${String(says)}, lists ${String(rows)}`)
  );
}
