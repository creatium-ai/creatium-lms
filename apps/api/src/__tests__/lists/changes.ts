import { sql, type SQL } from 'drizzle-orm';
import { momentOf, ROWS } from './alike.js';
import { type ListedCompany } from './company.js';

/** What somebody else does to a list while a person goes through its pages. */
export interface Changes {
  /** Gives a row another place: before all others, or after them. */
  move?: (id: string, to: 'first' | 'last', company: ListedCompany) => SQL;
  /** Its cursor ends with 400 once the last one shown was moved, instead of going on. */
  startsAgain?: true;
  remove?: (id: string, company: ListedCompany) => SQL;
  /** Adds one row before all others and one after them, or at the end where new rows go. */
  add?: (company: ListedCompany) => SQL[];
}

const PLACE = { first: '!', last: '\u{10FFFD}' } as const;
const t = sql.identifier;

const rename = (table: string, column: string) => (id: string, to: 'first' | 'last') =>
  sql`update ${t(table)} set ${t(column)} = ${`${PLACE[to]} ${id}`} where id = ${id}`;
const removeFrom = (table: string) => (id: string) => sql`delete from ${t(table)} where id = ${id}`;

// What was given with it goes first, as when somebody deletes it.
const removePath = (id: string) => sql`
  with given as (delete from learning_path_assignments where path_id = ${id})
  delete from learning_paths where id = ${id}`;
const removeGroup = (id: string) => sql`
  with paths as (delete from learning_path_assignments where group_id = ${id}),
    rules as (delete from enrolment_rules where group_id = ${id}),
    categories as (delete from category_rules where group_id = ${id})
  delete from groups where id = ${id}`;

/** The same row again with another id, and with what is given in `other`. */
const copyOf = (table: string, id: SQL, other: object) => sql`
  insert into ${t(table)}
  select made.* from ${t(table)} was, jsonb_populate_record(was,
    ${JSON.stringify(other)}::jsonb || jsonb_build_object('id', gen_random_uuid())) made
  where was.id = (${id})`;

const oneOf = (table: string, { organisationId }: ListedCompany) =>
  sql`select id from ${t(table)} where organisation_id = ${organisationId} limit 1`;

const addNamed = (table: string, column: string, more: () => object = () => ({})) => ({
  add: (company: ListedCompany) =>
    Object.values(PLACE).map((name) =>
      copyOf(table, oneOf(table, company), { [column]: name, ...more() }),
    ),
});
/** Two more at the first and the last moment of the others. */
const addTimed = (table: string, column = 'created_at', more: () => object = () => ({})) => ({
  add: (company: ListedCompany) =>
    [0, ROWS - 1].map((index) =>
      copyOf(table, oneOf(table, company), { [column]: momentOf(index), ...more() }),
    ),
});
const person = () => ({ email: `new-${crypto.randomUUID()}@example.test`, external_id: null });

/** A text gets its place from its id, so some of these many come before, between and after. */
const addTexts = ({ organisationId, course, question }: ListedCompany) => [
  sql`insert into survey_answers (organisation_id, course_id, shown, answers)
    select ${organisationId}, ${course}, true,
      jsonb_build_object(${question}::text, jsonb_build_object('text', 'New ' || number))
    from generate_series(1, ${ROWS}::int) number`,
];

const addRemovedItems = ({ removedItemsCourse }: ListedCompany) =>
  [2, 0].map((days) =>
    copyOf(
      'course_items',
      sql`select id from course_items where course_id = ${removedItemsCourse} limit 1`,
      { removed_at: new Date(Date.now() - days * 86_400_000).toISOString() },
    ),
  );

/** Each is kept at a place of its own, which has its id. */
const addBackups = ({ organisationId }: ListedCompany) =>
  [0, ROWS - 1].map((index) => {
    const id = crypto.randomUUID();
    return sql`insert into course_backups
      (id, organisation_id, course_id, title, storage_key, byte_size, digest, created_at, ready_at)
      values (${id}, ${organisationId}, gen_random_uuid(), 'New',
        ${`course-backups/${organisationId}/${id}`}, 1, 'new', ${momentOf(index)}, now())`;
  });

const ANNOUNCEMENTS = {
  remove: removeFrom('course_announcements'),
  ...addTimed('course_announcements'),
};
const ENTRIES = { remove: removeFrom('collection_entries'), ...addTimed('collection_entries') };
const PEOPLE = { move: rename('users', 'display_name') };
const COURSES = { move: rename('courses', 'title'), ...addNamed('courses', 'title') };
const UNITS = {
  move: rename('org_units', 'name'),
  remove: removeFrom('org_units'),
  ...addNamed('org_units', 'name', () => ({ source_id: crypto.randomUUID() })),
};
const PATHS = {
  move: rename('learning_paths', 'title'),
  remove: removePath,
  ...addNamed('learning_paths', 'title'),
};
const GROUPS = { move: rename('groups', 'name'), remove: removeGroup };
const ENROLMENTS = { remove: removeFrom('enrolments') };

/** For names that nobody can remove, only change. */
const renamed = (table: string) => ({ move: rename(table, 'name'), ...addNamed(table, 'name') });

const DUE = { first: '2020-01-01T00:00:00Z', last: null } as const;
const ENROLLED = { first: '2100-01-01T00:00:00Z', last: '2000-01-01T00:00:00Z' } as const;
const MINE = ({ learner }: ListedCompany) => sql`user_id = ${learner.id}`;

/** One more course with the same words, given to the learner before or after all others. */
const oneMoreCourse = (company: ListedCompany, at: string) => sql`
  with made as (${copyOf('courses', sql`${company.course}`, {})} returning id)
  insert into enrolments (organisation_id, user_id, course_id, created_at)
  select ${company.organisationId}, ${company.learner.id}, id, ${at}::timestamptz from made`;

/** One more course that people can join, before or after all others. */
const oneMoreOffer = (company: ListedCompany, title: string) => sql`
  with made as (${copyOf('courses', sql`${company.course}`, { title })} returning id)
  insert into course_catalog_settings (organisation_id, course_id, enabled)
  select ${company.organisationId}, id, true from made`;

/** One more person with the badge, before or after all others. */
const oneMoreHolder = (company: ListedCompany, name: string) => sql`
  with made as (${copyOf('users', oneOf('users', company), { display_name: name, ...person() })}
    returning id)
  insert into badge_awards (organisation_id, badge_id, user_id)
  select ${company.organisationId}, ${company.badge}, id from made`;

const TARGETS: Changes = {
  move: rename('skills', 'name'),
  remove: (id, { job }) =>
    sql`delete from role_skill_targets where job_role_id = ${job} and skill_id = ${id}`,
  add: ({ organisationId, job }) => [
    sql`with made as (insert into skills (organisation_id, name)
      values (${organisationId}, ${PLACE.first}), (${organisationId}, ${PLACE.last}) returning id)
      insert into role_skill_targets (organisation_id, job_role_id, skill_id, target_level)
      select ${organisationId}, ${job}, id, 3 from made`,
  ],
};

/** By route and cursor. */
export const CHANGES: Readonly<Record<string, Changes>> = {
  '/admin/notifications/people': {
    ...PEOPLE,
    remove: (id) => sql`update users set status='invited' where id=${id}`,
    ...addNamed('users', 'display_name', () => ({ ...person(), status: 'active' })),
  },
  '/admin/notifications': {
    remove: removeFrom('notifications'),
    ...addTimed('notifications', 'send_at'),
  },
  // Nothing in the log is ever changed or removed.
  '/audit-events': addTimed('audit_events'),
  '/learning-events': addTimed('learning_events', 'happened_at'),
  '/courses': {
    ...COURSES,
    remove: (id) => sql`update courses set deleted_at = now(), published = false where id = ${id}`,
  },
  '/courses/:courseId/announcements': ANNOUNCEMENTS,
  '/category-rules': { remove: removeFrom('category_rules') },
  '/courses/:courseId/enrolment-rules': { remove: removeFrom('enrolment_rules') },
  '/courses/:courseId/group-people': {
    ...PEOPLE,
    startsAgain: true,
    remove: (id, { course }) =>
      sql`update enrolments set removed_at = now() where course_id = ${course} and user_id = ${id}`,
  },
  '/courses/:courseId/entries': ENTRIES,
  '/me/attempts/:attemptId/entries': ENTRIES,
  '/courses/:courseId/removed-items': {
    remove: (id) =>
      sql`update course_items set removed_at = now() - interval '31 days' where id = ${id}`,
    add: addRemovedItems,
  },
  // Nobody can change what they wrote. It goes with its author, or when its course does.
  '/courses/:courseId/session-dates/:dateId/people': { remove: removeFrom('session_sign_ups') },
  '/courses/:courseId/survey/questions/:questionId/texts': {
    remove: (text, { question }) =>
      sql`delete from survey_answers where answers -> ${question}::text ->> 'text' = ${text}`,
    add: addTexts,
  },
  '/badges/:id/people': {
    ...PEOPLE,
    startsAgain: true,
    remove: (id) => sql`update badge_awards set taken_back_at = now() where user_id = ${id}`,
    add: (company) => Object.values(PLACE).map((name) => oneMoreHolder(company, name)),
  },
  '/company-policies/:id/people': {
    ...PEOPLE,
    startsAgain: true,
    remove: (id) =>
      sql`update users set status = 'deactivated', deactivated_at = now() where id = ${id}`,
    ...addNamed('users', 'display_name', person),
  },
  // A newer file takes the place of an old one.
  '/course-backups': {
    remove: (id) => sql`update course_backups set replaced_at = now() where id = ${id}`,
    add: addBackups,
  },
  '/deleted-courses': {
    remove: (id) => sql`update courses set deleted_at = null where id = ${id}`,
    add: (company) => [
      copyOf(
        'courses',
        sql`select id from courses where organisation_id = ${company.organisationId}
          and deleted_at is not null limit 1`,
        { deleted_at: momentOf(0) },
      ),
    ],
  },
  '/groups': { ...GROUPS, ...addNamed('groups', 'name') },
  '/groups/:id/members': {
    ...PEOPLE,
    startsAgain: true,
    remove: (id, { group }) =>
      sql`delete from group_members where group_id = ${group} and user_id = ${id}`,
  },
  '/job-roles': renamed('job_roles'),
  '/job-roles/:id': {
    ...PEOPLE,
    remove: (id, { job }) =>
      sql`update learner_profiles set job_role_id = null where job_role_id = ${job} and user_id = ${id}`,
    add: ({ organisationId, job, admin }) => [
      sql`insert into learner_profiles (organisation_id, job_role_id, user_id)
        values (${organisationId}, ${job}, ${admin.id})`,
    ],
  },
  '/job-roles/:id?targetCursor': TARGETS,
  '/learning-paths': PATHS,
  '/learning-paths/:pathId/assignments': { remove: removeFrom('learning_path_assignments') },
  '/library-items': { remove: removeFrom('library_items'), ...addTimed('library_items') },
  '/questions': { remove: removeFrom('questions'), ...addTimed('questions') },
  '/me/catalog': {
    move: COURSES.move,
    remove: (id) => sql`delete from course_catalog_settings where course_id = ${id}`,
    add: (company) => Object.values(PLACE).map((title) => oneMoreOffer(company, title)),
  },
  '/me/courses': ENROLMENTS,
  '/me/courses/:courseId/announcements': ANNOUNCEMENTS,
  '/me/learning-paths': {
    move: (id, to) =>
      sql`update learning_path_learners set due_at = ${DUE[to]} where path_id = ${id}`,
    remove: removePath,
  },
  '/me/messages': { remove: removeFrom('message_conversations') },
  '/me/messages/:id': { remove: removeFrom('messages') },
  '/me/community': { remove: removeFrom('community_posts') },
  '/me/community/:id': { remove: removeFrom('community_posts') },
  '/me/notifications': { remove: removeFrom('notifications') },
  '/me/lesson-search': {
    move: (id, to, company) =>
      sql`update enrolments set created_at = ${ENROLLED[to]} where course_id = ${id}
        and ${MINE(company)}`,
    startsAgain: true,
    remove: (id, company) =>
      sql`delete from enrolments where course_id = ${id} and ${MINE(company)}`,
    add: (company) => Object.values(ENROLLED).map((at) => oneMoreCourse(company, at)),
  },
  '/org-units': UNITS,
  '/org-units/:id/members': {
    ...PEOPLE,
    remove: (id, { unit }) =>
      sql`delete from org_unit_members where org_unit_id = ${unit} and user_id = ${id}`,
  },
  '/org-units/:id/roles': {
    ...PEOPLE,
    remove: (id, { unit }) =>
      sql`delete from role_assignments where org_unit_id = ${unit} and user_id = ${id}`,
  },
  '/people': {
    ...PEOPLE,
    remove: removeFrom('users'),
    ...addNamed('users', 'display_name', person),
  },
  '/people/:id/groups': GROUPS,
  '/people/:id/job-title': TARGETS,
  '/progress/at-risk': ENROLMENTS,
  '/progress/courses': COURSES,
  '/progress/courses/:courseId/gradebook': ENROLMENTS,
  '/progress/courses/:courseId/hand-ins': { remove: removeFrom('hand_ins') },
  '/progress/courses/:courseId/learners': ENROLMENTS,
  '/progress/learning-paths': PATHS,
  '/progress/learning-paths/:pathId/learners': {
    move: (id, to) =>
      sql`update learning_path_learners set due_at = ${DUE[to]} where user_id = ${id}`,
    remove: (id, { path }) =>
      sql`update learning_path_learners set removed_at = now()
        where path_id = ${path} and user_id = ${id}`,
  },
  '/progress/people/:id/courses': ENROLMENTS,
  '/progress/units': UNITS,
  '/saved-reports/:id/rows': {
    move: (id, to) => sql`update users set display_name = ${PLACE[to]}
      where id = (select user_id from enrolments where id = ${id})`,
    startsAgain: true,
    ...ENROLMENTS,
  },
  '/assessment-skills': renamed('skills'),
  '/skills': renamed('skills'),
};
