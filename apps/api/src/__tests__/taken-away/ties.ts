import { schema } from '@open-lms/db';
import { type courses } from './contents.js';
import { type Ids, type Name } from './company.js';
import { type UndoableWorld } from './world.js';

const DAY_MS = 86_400_000;
const NO_DAY = { kind: 'none' };
const inDays = (days: number) => ({
  kind: 'fixed',
  at: new Date(Date.now() + days * DAY_MS).toISOString(),
});

export interface Made {
  who: Ids<Name>;
  units: Ids<'Division' | 'North' | 'South'>;
  groups: Ids<'Newcomers' | 'Veterans' | 'Nobody yet'>;
  courses: Awaited<ReturnType<typeof courses>>;
}

const CORE = 'urn:ietf:params:scim:schemas:core:2.0:';

const groupOf = (groupId: string) => ({ kind: 'group', groupId });
const unitOf = (orgUnitId: string) => ({ kind: 'unit', orgUnitId, includeDescendants: true });

/** Who is given which course, in each way there is. */
async function rules({ sure }: UndoableWorld, { units, groups, courses: { ids } }: Made) {
  const rule = async (course: string, target: object, due: object = NO_DAY) =>
    (await sure('ada', 'post', `/courses/${course}/enrolment-rules`, { target, due })).id;
  return {
    byGroup: await rule(ids['By group'], groupOf(groups.Newcomers), inDays(7)),
    byTeam: await rule(ids['By team'], unitOf(units.Division), { kind: 'relative', days: 5 }),
    byBoth: await rule(ids['By both'], groupOf(groups.Newcomers)),
    film: await rule(ids['A film'], { kind: 'organisation' }),
    after: await rule(ids.Afterwards, { kind: 'course', afterCourseId: ids['By hand'] }),
    unused: await rule(ids.Unused, groupOf(groups['Nobody yet'])),
    afterUnused: await rule(ids['After unused'], { kind: 'course', afterCourseId: ids.Unused }),
  };
}

async function byHand({ sure }: UndoableWorld, { who, courses: { ids } }: Made) {
  const enroll = (course: string, person: string, due: object = NO_DAY) =>
    sure('ada', 'put', `/courses/${course}/enrolments/${person}`, { due });
  for (const person of [who.lena, who.gina]) {
    await enroll(ids['By hand'], person, inDays(4));
    await enroll(ids['By both'], person);
    await enroll(ids['A tool'], person, inDays(7));
  }
}

async function paths({ sure }: UndoableWorld, { who, units, groups, courses: { ids } }: Made) {
  const path = async (title: string, courseIds: string[], targets: object[]) => {
    const { id } = await sure('ada', 'post', '/learning-paths', { title });
    await sure('ada', 'put', `/learning-paths/${id}/courses`, { courseIds });
    const assignments: string[] = [];
    for (const target of targets) {
      const body = { target, due: inDays(9) };
      const made = await sure('ada', 'post', `/learning-paths/${id}/assignments`, body);
      assignments.push(made.id);
    }
    return { id, assignments };
  };
  const person = (userId: string) => ({ kind: 'person', userId });
  return {
    Onboarding: await path(
      'Onboarding',
      [ids['By hand'], ids['By path']],
      [groupOf(groups.Veterans), person(who.lena)],
    ),
    Someday: await path('Someday', [ids.Unused], [groupOf(groups['Nobody yet'])]),
    Growing: await path('Growing', [ids['By path']], [unitOf(units.North)]),
  };
}

/**
 * Lena has begun every course, and picked the tool to go on with. She and Gina were marked as
 * finished with the one that another one follows.
 */
async function learning({ sure }: UndoableWorld, { who, courses: { ids, divided } }: Made) {
  const course = ids['By hand'];
  const day = new Date().toISOString().slice(0, 'YYYY-MM-DD'.length);
  for (const person of [who.gina, who.lena]) {
    const mark = `/courses/${course}/enrolments/${person}/completion`;
    await sure('ada', 'put', mark, { day, reason: 'Was there' });
  }
  // The third one is taken away later. One that nobody began would leave no row.
  for (const { id } of [divided.modules[0].items[0], divided.modules[0].items[2]]) {
    await sure('lena', 'post', `/me/courses/${course}/items/${id}/launch`);
  }
  for (const title of [
    'By group',
    'By team',
    'By both',
    'By path',
    'Afterwards',
    'A tool',
  ] as const) {
    await sure('lena', 'post', `/me/courses/${ids[title]}/launch`);
  }
  await sure('lena', 'put', '/me/active-course', { courseId: ids['A tool'] });
}

/** What each person has of their own: a calendar address, and a service they connected. */
async function owned({ sure, db, org }: UndoableWorld, { who }: Made) {
  const calendars: Partial<Ids<Name>> = {};
  for (const name of ['lena', 'gina'] as const) {
    const { url } = await sure<{ url: string }>(name, 'post', '/me/calendar-link', {
      replaces: null,
    });
    calendars[name] = /calendar\/([^/]+)\.ics/.exec(url)?.[1];
    await db.insert(schema.connectorConnections).values({
      ...{ organisationId: org, userId: who[name] },
      ...{ provider: 'google_drive', sealedKey: 'sealed', sealedWith: 'k1' },
    });
  }
  return calendars as Ids<'lena' | 'gina'>;
}

async function settings({ sure, db, org }: UndoableWorld, { units }: Made) {
  // Through the API these ask for a mail server first.
  await db.insert(schema.courseEmailSettings).values({ organisationId: org });
  const days = { daysBefore: [7, 5, 4], daysAfter: [1] };
  await db
    .insert(schema.dueReminderSettings)
    .values({ organisationId: org, enabled: true, ...days });
  await sure('ada', 'patch', '/admin/mcp', {
    enabled: true,
    chatgpt: true,
    claude: true,
    version: 0,
  });
  await sure('ada', 'put', '/admin/ai-coach', {
    isOn: true,
    remembers: true,
    name: 'Coach Cora',
    url: null,
  });
  const mapping = { groupPath: '/North leads', role: 'manager', orgUnitId: units.North };
  return (await sure('ada', 'post', '/admin/group-role-mappings', mapping)).id;
}

/** What the directory of the company keeps: a person and a group, which has a course. */
async function directory({ sure }: UndoableWorld, { who, courses: { ids } }: Made) {
  const issued = await sure<{ id: string; token: string }>('ada', 'post', '/admin/scim/tokens', {
    label: 'Directory',
  });
  const add = async (kind: string, body: object) =>
    (await sure(issued.token, 'post', `/scim/v2/${kind}s`, { schemas: [CORE + kind], ...body })).id;
  const person = await add('User', {
    userName: 'dora@example.test',
    displayName: 'Dora Directory',
  });
  const members = [{ value: person }, { value: who.luis }];
  const group = await add('Group', { displayName: 'From the directory', members });
  const rule = { target: groupOf(group), due: NO_DAY };
  const { id } = await sure('ada', 'post', `/courses/${ids['By both']}/enrolment-rules`, rule);
  return { tokenId: issued.id, token: issued.token, person, group, rule: id };
}

async function invited({ sure }: UndoableWorld, { units }: Made) {
  const body = { emails: ['inga@example.test'], role: 'manager', unitId: units.South };
  const { results } = await sure<{ results: { personId: string; link: string }[] }>(
    'ada',
    'post',
    '/invites',
    body,
  );
  return { person: results[0].personId, token: results[0].link.split('/').at(-1) ?? '' };
}

/** What ties the people of the company to its courses, and each to their own things. */
export async function ties(w: UndoableWorld, made: Made) {
  const mapping = await settings(w, made);
  const given = { rules: await rules(w, made), paths: await paths(w, made) };
  await byHand(w, made);
  const scim = await directory(w, made);
  await learning(w, made);
  const own = { calendars: await owned(w, made), invite: await invited(w, made) };
  return { mapping, scim, ...given, ...own };
}
