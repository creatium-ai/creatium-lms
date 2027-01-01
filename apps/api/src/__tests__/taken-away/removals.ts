import { schema } from '@open-lms/db';
import { sql } from 'drizzle-orm';
import { sweepDeletedCourses } from '../../deleted-courses.js';
import { silentLog } from '../../http/request-context.js';
import { type Company, type Name } from './company.js';
import { type CourseName } from './contents.js';

type Method = 'delete' | 'post' | 'put' | 'patch';
export type Step = readonly [method: Method, path: string, body?: object, by?: string];

/** One thing taken away, and who notices. Whoever is not named keeps all they had. */
export interface Removal {
  what: string;
  steps: (c: Company) => (Step | (() => Promise<void>))[];
  /** What no answer may name any more: ids, and names. */
  gone?: (c: Company) => string[];
  /** The answers that rightly go on naming it. */
  keptIn?: (c: Company) => string[];
  /** The addresses that answered before, and find nothing now. */
  closed?: (c: Company) => string[];
  /** What an admin does not read at an address any more. */
  out?: (c: Company) => (readonly [path: string, name: string])[];
  /** Why it is still named elsewhere. Needed where nothing is `gone`. */
  stays?: string;
  /** The courses a learner cannot open any more. */
  loses?: Partial<Record<Name, readonly CourseName[] | 'everything'>>;
  /** Whom the lead of a team reads about, and whether the author reads courses, when it changes. */
  staff?: { team: Name[] } | { writes: boolean };
}

const deactivated = (id: string): Step => ['post', `/people/${id}/deactivate`];
const outOfTeam = (unit: string, person: string): Step => [
  'delete',
  `/org-units/${unit}/members/${person}`,
];
const noLead = ({ units, who }: Company): Step => [
  'delete',
  `/org-units/${units.North}/roles/manager/people/${who.mona}`,
];
const noMapping = ({ mapping }: Company): Step => [
  'delete',
  `/admin/group-role-mappings/${mapping}`,
];
const rulesOf = (course: string) => `/courses/${course}/enrolment-rules`;
const noRule = (course: string, rule: string): Step => ['delete', `${rulesOf(course)}/${rule}`];
const notGiven = (path: Company['paths']['Onboarding']): Step[] =>
  path.assignments.map((id) => ['delete', `/learning-paths/${path.id}/assignments/${id}`]);

const calendarOf = ({ calendars }: Company, name: 'lena' | 'gina') =>
  `/calendar/${calendars[name]}`;

const PEOPLE: Removal[] = [
  {
    what: 'someone in every team and group is deactivated',
    steps: ({ who }) => [deactivated(who.gina)],
    closed: (c) => [`/admin/learners/${c.who.gina}/profile`, calendarOf(c, 'gina')],
    out: ({ who, paths }) => [
      [`/progress/learning-paths/${paths.Onboarding.id}/learners`, who.gina],
    ],
    stays: 'Lists of people show who is deactivated, and what they did.',
    loses: { gina: 'everything' },
  },
  {
    what: 'someone is deactivated and comes back',
    steps: ({ who }) => [deactivated(who.gina), ['post', `/people/${who.gina}/reactivate`]],
    closed: (c) => [calendarOf(c, 'gina')],
    stays: 'They are back, and make a new link for their calendar.',
  },
  {
    what: 'an invite is cancelled',
    steps: ({ invite }) => [['post', `/people/${invite.person}/invite/cancel`]],
    closed: ({ invite }) => [`/invites/open/${invite.token}`],
    stays: 'The invited person is kept as deactivated.',
  },
  {
    what: 'the directory deletes a person',
    steps: ({ scim }) => [['delete', `/scim/v2/Users/${scim.person}`, undefined, scim.token]],
    out: ({ scim }) => [[`/groups/${scim.group}/members`, scim.person]],
    stays: 'The person is kept as deactivated.',
  },
  {
    what: 'a team has no lead any more',
    steps: (c) => [noLead(c)],
    out: ({ units, who }) => [
      [`/org-units/${units.North}/roles`, who.mona],
      [`/people/${who.mona}/unit-roles`, units.North],
    ],
    stays: 'Only the role is gone, not the person or the team.',
    staff: { team: [] },
  },
  {
    what: 'an author is not one any more',
    steps: ({ who }) => [['delete', `/people/${who.arno}/roles/author`]],
    out: () => [['/people', 'author']],
    stays: 'Only the role is gone, not the person.',
    staff: { writes: false },
  },
  {
    what: 'a group of the directory gives no role any more',
    steps: (c) => [noMapping(c)],
    gone: ({ mapping }) => [mapping, '/North leads'],
    closed: ({ mapping }) => [`/admin/group-role-mappings/${mapping}`],
  },
];

const TEAMS_AND_GROUPS: Removal[] = [
  {
    what: 'someone leaves their team',
    steps: ({ units, who }) => [outOfTeam(units.North, who.lena)],
    out: ({ units, who }) => [[`/org-units/${units.North}/members`, who.lena]],
    stays: 'Only the place in the team is gone, not the person or the team.',
    staff: { team: ['gina'] },
    loses: { lena: ['By team'] },
  },
  {
    // The team above still gives the course to those in the other one.
    what: 'a team is deleted',
    steps: (c) => [
      outOfTeam(c.units.North, c.who.lena),
      outOfTeam(c.units.North, c.who.gina),
      noLead(c),
      noMapping(c),
      ...notGiven(c.paths.Growing),
      ['delete', `/org-units/${c.units.North}`],
    ],
    gone: ({ units, mapping, paths }) => [
      ...[units.North, 'North', mapping],
      ...paths.Growing.assignments,
    ],
    closed: ({ units }) => [`/org-units/${units.North}`],
    staff: { team: [] },
    loses: { lena: ['By team'] },
  },
  {
    what: 'a group with courses is deleted',
    steps: ({ groups, rules, courses: { ids } }) => [
      noRule(ids['By group'], rules.byGroup),
      noRule(ids['By both'], rules.byBoth),
      ['delete', `/groups/${groups.Newcomers}`],
    ],
    gone: ({ groups, rules }) => [groups.Newcomers, 'Newcomers', rules.byBoth],
    closed: ({ groups }) => [`/groups/${groups.Newcomers}`],
    out: ({ rules, courses: { ids } }) => [[rulesOf(ids['By group']), rules.byGroup]],
    loses: { lena: ['By group'], gina: ['By group'] },
  },
  {
    what: 'the directory deletes a group',
    steps: ({ scim, courses: { ids } }) => [
      noRule(ids['By both'], scim.rule),
      ['delete', `/scim/v2/Groups/${scim.group}`, undefined, scim.token],
    ],
    gone: ({ scim }) => [scim.group, 'From the directory', scim.rule],
    closed: ({ scim }) => [`/groups/${scim.group}`],
    loses: { luis: ['By both'] },
  },
];

const mine = ({ courses: { ids }, who }: Company, course: CourseName) =>
  `/courses/${ids[course]}/enrolments/${who.lena}`;

const GIVEN: Removal[] = [
  {
    what: 'a course is not for everyone any more',
    steps: ({ rules, courses: { ids } }) => [noRule(ids['A film'], rules.film)],
    out: ({ rules, courses: { ids } }) => [[rulesOf(ids['A film']), rules.film]],
    stays: 'Only the rule is gone, not the course.',
    loses: { lena: ['A film'], luis: ['A film'], gina: ['A film'] },
  },
  {
    what: 'a course does not follow another any more',
    steps: ({ rules, courses: { ids } }) => [noRule(ids.Afterwards, rules.after)],
    gone: ({ rules }) => [rules.after],
    loses: { lena: ['Afterwards'], gina: ['Afterwards'] },
  },
  {
    what: 'a course is taken back that a learning path gives too',
    steps: (c) => [['delete', mine(c, 'By hand')]],
    stays: 'The learning path still gives it.',
  },
  {
    what: 'a course is taken back that nothing else gives',
    steps: (c) => [['delete', mine(c, 'A tool')]],
    out: (c) => [[calendarOf(c, 'lena'), c.courses.ids['A tool']]],
    stays: 'Progress keeps the course as removed, with what was done in it.',
    loses: { lena: ['A tool'] },
  },
  {
    what: 'the course that another one follows is not completed after all',
    steps: (c) => [['delete', `${mine(c, 'By hand')}/completion`]],
    out: ({ who }) => [[`/progress/people/${who.lena}/courses`, 'Was there']],
    stays: 'Only the mark is gone, not the course.',
    loses: { lena: ['Afterwards'] },
  },
  {
    what: 'a learning path is deleted',
    steps: ({ paths }) => [
      ...notGiven(paths.Onboarding),
      ['delete', `/learning-paths/${paths.Onboarding.id}`],
    ],
    gone: ({ paths: { Onboarding } }) => [Onboarding.id, 'Onboarding', ...Onboarding.assignments],
    closed: ({ paths }) => [`/learning-paths/${paths.Onboarding.id}`],
    loses: { luis: ['By hand', 'By path'] },
  },
  {
    what: 'a course is taken out of a learning path',
    steps: ({ paths, courses: { ids } }) => [
      ['put', `/learning-paths/${paths.Onboarding.id}/courses`, { courseIds: [ids['By hand']] }],
    ],
    out: ({ paths, courses: { ids } }) => [
      [`/learning-paths/${paths.Onboarding.id}`, ids['By path']],
    ],
    stays: 'Only its place in the path is gone, not the course.',
    loses: { luis: ['By path'] },
  },
];

const deleted = ({ courses: { ids } }: Company): Step => ['delete', `/courses/${ids.Unused}`];
const restored = ({ courses: { ids } }: Company): Step => [
  'post',
  `/deleted-courses/${ids.Unused}/restore`,
];
const goneWithIt = ({ courses: { ids }, rules }: Company) => [ids.Unused, 'Unused', rules.unused];
/** What gave it to people does not come back with it. */
const notGivenAgain = ({ paths, courses: { ids }, rules }: Company) =>
  [
    [rulesOf(ids['After unused']), rules.afterUnused],
    [`/learning-paths/${paths.Someday.id}`, ids.Unused],
  ] satisfies [string, string][];
const unpublished = (course: CourseName): Removal => ({
  what: `the course "${course}" is unpublished`,
  steps: ({ courses: { ids } }) => [['post', `/courses/${ids[course]}/unpublish`]],
  stays: 'It is a draft, which admins and authors still read.',
});
const archived = (item: string): Step => ['post', `/library-items/${item}/archive`];
/** Refused while a course or an item that is offered opens it. */
const toolRemoved = (c: Company): Step[] => [
  archived(c.shelf.items.Sketching),
  deleted(c),
  ['delete', `/admin/lti/tools/${c.shelf.tools.Whiteboard}`],
];

const theTool = ({ shelf }: Company) => [shelf.tools.Whiteboard, 'Whiteboard'];
const toolItself = ({ shelf }: Company) => `/admin/lti/tools/${shelf.tools.Whiteboard}`;
const sketching = ({ shelf }: Company) => `/library-items/${shelf.items.Sketching}`;

type Kept = (place: { module: string; item: string }) => boolean;

/** Saves the lessons of "By hand" with only those that are kept. */
function saved({ courses: { ids, divided } }: Company, kept: Kept): Step {
  const modules = divided.modules
    .map(({ id, title, items }) => ({
      ...{ id, title },
      items: items
        .filter((item) => kept({ module: title, item: item.title }))
        .map((item) => ({ id: item.id, title: item.title })),
    }))
    .filter(({ items }) => items.length > 0);
  return ['put', `/courses/${ids['By hand']}/modules`, { revision: divided.revision, modules }];
}

const COURSES: Removal[] = [
  // Whoever completed a course keeps it under My courses.
  { ...unpublished('By hand'), loses: { luis: ['By hand'] } },
  {
    what: 'a course is deleted for good a month later',
    steps: (c) => [
      deleted(c),
      async () => {
        const deletedAt = sql`${schema.courses.deletedAt} - interval '31 days'`;
        await c.db.update(schema.courses).set({ deletedAt });
        await sweepDeletedCourses(c.db, silentLog);
      },
    ],
    gone: goneWithIt,
    closed: ({ courses: { ids } }) => [`/courses/${ids.Unused}`],
    out: notGivenAgain,
  },
  {
    what: 'a course is deleted and brought back',
    steps: (c) => [deleted(c), restored(c)],
    gone: ({ rules }) => [rules.unused],
    out: notGivenAgain,
  },
  {
    what: 'a module is removed, and lessons of another one',
    steps: (c) => [
      saved(c, ({ module, item }) => module !== 'Finish' && !['Try it', 'Read it'].includes(item)),
    ],
    // Where a lesson that was taken out can be brought back. And the learning log keeps what
    // happened, for an audit: only who may read it finds the lesson named there.
    keptIn: ({ courses: { ids } }) => [
      `/courses/${ids['By hand']}/removed-items`,
      '/learning-events',
      `/learning-events?courseId=${ids['By hand']}`,
    ],
    gone: ({ courses: { divided } }) => {
      const [start, finish] = divided.modules;
      const lessons = [start.items[1], start.items[2], finish.items[0]];
      return [finish.id, 'Finish', ...lessons.flatMap(({ id, title }) => [id, title])];
    },
  },
  {
    what: 'a library item of a published course is archived',
    steps: ({ shelf }) => [archived(shelf.items.Handbook)],
    out: ({ shelf }) => [['/library-items', shelf.items.Handbook]],
    stays: 'The course keeps its lesson, and the item can be restored.',
  },
  {
    what: 'a tool is removed',
    steps: toolRemoved,
    gone: (c) => [...goneWithIt(c), ...theTool(c)],
    // The course can be restored, and the archived item says which tool it opened.
    keptIn: (c) => ['/deleted-courses', sketching(c)],
    closed: (c) => [toolItself(c), `/courses/${c.courses.ids.Unused}`],
    out: ({ shelf }) => [['/library-items', shelf.items.Sketching]],
  },
  {
    what: 'a course comes back after its tool was removed',
    steps: (c) => [...toolRemoved(c), restored(c)],
    gone: (c) => [c.rules.unused, ...theTool(c)],
    // Its lesson has no other tool until somebody chooses one.
    keptIn: (c) => [sketching(c), `/courses/${c.courses.ids.Unused}/modules`],
    closed: (c) => [toolItself(c)],
    out: notGivenAgain,
  },
];

export const REMOVALS = [...PEOPLE, ...TEAMS_AND_GROUPS, ...GIVEN, ...COURSES];

/** Refused, because something else still needs it. */
interface Refused {
  what: string;
  first?: (c: Company) => Step[];
  step: (c: Company) => Step;
  says: string;
}
export const REFUSED: Refused[] = [
  {
    what: 'a tool in a published course',
    step: ({ shelf }) => ['delete', `/admin/lti/tools/${shelf.tools.Simulator}`],
    says: 'open this tool',
  },
  {
    what: 'a team with a lead, people and courses',
    step: ({ units }) => ['delete', `/org-units/${units.North}`],
    says: 'still in use',
  },
  {
    what: 'a group that a course is given to',
    step: ({ groups }) => ['delete', `/groups/${groups.Newcomers}`],
    says: 'still in use',
  },
  {
    what: 'a learning path that people have',
    step: ({ paths }) => ['delete', `/learning-paths/${paths.Onboarding.id}`],
    says: 'given to people',
  },
  {
    what: 'the course that another one follows',
    step: ({ courses: { ids } }) => ['delete', `/courses/${ids['By hand']}`],
    says: 'People are enrolled',
  },
  {
    what: 'the last admin, who takes it from themselves',
    first: ({ who }) => [['delete', `/people/${who.boris}/roles/admin`]],
    step: ({ who }) => ['delete', `/people/${who.ada}/roles/it_admin`],
    says: 'your own last role',
  },
];
