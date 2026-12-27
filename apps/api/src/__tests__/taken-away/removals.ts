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
  /** What no list may name any more: ids, and names. */
  gone?: (c: Company) => string[];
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
const noRule = (course: string, rule: string): Step => [
  'delete',
  `/courses/${course}/enrolment-rules/${rule}`,
];
const notGiven = (path: Company['paths']['Onboarding']): Step[] =>
  path.assignments.map((id) => ['delete', `/learning-paths/${path.id}/assignments/${id}`]);

const PEOPLE: Removal[] = [
  {
    what: 'someone in every team and group is deactivated',
    steps: ({ who }) => [deactivated(who.gina)],
    loses: { gina: 'everything' },
  },
  {
    what: 'someone is deactivated and comes back',
    steps: ({ who }) => [deactivated(who.gina), ['post', `/people/${who.gina}/reactivate`]],
  },
  {
    what: 'an invite is cancelled',
    steps: ({ invite }) => [['post', `/people/${invite.person}/invite/cancel`]],
  },
  {
    what: 'the directory deletes a person',
    steps: ({ scim }) => [['delete', `/scim/v2/Users/${scim.person}`, undefined, scim.token]],
  },
  { what: 'a team has no lead any more', steps: (c) => [noLead(c)], staff: { team: [] } },
  {
    what: 'an author is not one any more',
    steps: ({ who }) => [['delete', `/people/${who.arno}/roles/author`]],
    staff: { writes: false },
  },
  {
    what: 'a group of the directory gives no role any more',
    steps: (c) => [noMapping(c)],
    gone: ({ mapping }) => [mapping, '/North leads'],
  },
];

const TEAMS_AND_GROUPS: Removal[] = [
  {
    what: 'someone leaves their team',
    steps: ({ units, who }) => [outOfTeam(units.North, who.lena)],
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
    gone: ({ units, mapping }) => [units.North, 'North', mapping],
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
    gone: ({ groups, rules }) => [groups.Newcomers, 'Newcomers', rules.byGroup, rules.byBoth],
    loses: { lena: ['By group'], gina: ['By group'] },
  },
  {
    what: 'the directory deletes a group',
    steps: ({ scim, courses: { ids } }) => [
      noRule(ids['By both'], scim.rule),
      ['delete', `/scim/v2/Groups/${scim.group}`, undefined, scim.token],
    ],
    gone: ({ scim }) => [scim.group, 'From the directory', scim.rule],
    loses: { luis: ['By both'] },
  },
];

const mine = ({ courses: { ids }, who }: Company, course: CourseName) =>
  `/courses/${ids[course]}/enrolments/${who.lena}`;

const GIVEN: Removal[] = [
  {
    what: 'a course is not for everyone any more',
    steps: ({ rules, courses: { ids } }) => [noRule(ids['A film'], rules.film)],
    gone: ({ rules }) => [rules.film],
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
  },
  {
    what: 'a course is taken back that nothing else gives',
    steps: (c) => [['delete', mine(c, 'A tool')]],
    loses: { lena: ['A tool'] },
  },
  {
    what: 'the course that another one follows is not completed after all',
    steps: (c) => [['delete', `${mine(c, 'By hand')}/completion`]],
    loses: { lena: ['Afterwards'] },
  },
  {
    what: 'a learning path is deleted',
    steps: ({ paths }) => [
      ...notGiven(paths.Onboarding),
      ['delete', `/learning-paths/${paths.Onboarding.id}`],
    ],
    gone: ({ paths }) => [paths.Onboarding.id, 'Onboarding'],
    loses: { luis: ['By hand', 'By path'] },
  },
  {
    what: 'a course is taken out of a learning path',
    steps: ({ paths, courses: { ids } }) => [
      ['put', `/learning-paths/${paths.Onboarding.id}/courses`, { courseIds: [ids['By hand']] }],
    ],
    loses: { luis: ['By path'] },
  },
];

const deleted = ({ courses: { ids } }: Company): Step => ['delete', `/courses/${ids.Unused}`];
const restored = ({ courses: { ids } }: Company): Step => [
  'post',
  `/deleted-courses/${ids.Unused}/restore`,
];
const goneWithIt = ({ courses: { ids }, rules }: Company) => [
  ids.Unused,
  'Unused',
  rules.unused,
  rules.afterUnused,
];
const unpublished = (course: CourseName): Removal => ({
  what: `the course "${course}" is unpublished`,
  steps: ({ courses: { ids } }) => [['post', `/courses/${ids[course]}/unpublish`]],
});
const archived = (item: string): Step => ['post', `/library-items/${item}/archive`];
/** Refused while a course or an item that is offered opens it. */
const toolRemoved = (c: Company): Step[] => [
  archived(c.shelf.items.Sketching),
  deleted(c),
  ['delete', `/admin/lti/tools/${c.shelf.tools.Whiteboard}`],
];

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
  },
  { what: 'a course is deleted and brought back', steps: (c) => [deleted(c), restored(c)] },
  {
    what: 'a module is removed, and lessons of another one',
    steps: (c) => [
      saved(c, ({ module, item }) => module !== 'Finish' && !['Try it', 'Read it'].includes(item)),
    ],
    gone: ({ courses: { divided } }) => [
      ...[divided.modules[1].id, 'Finish', 'The end'],
      ...['Try it', 'Read it'],
    ],
  },
  {
    what: 'a library item of a published course is archived',
    steps: ({ shelf }) => [archived(shelf.items.Handbook)],
  },
  { what: 'a tool is removed', steps: toolRemoved, gone: goneWithIt },
  {
    what: 'a course comes back after its tool was removed',
    steps: (c) => [...toolRemoved(c), restored(c)],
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
