import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  asWritten,
  openTestDb,
  reasonOf,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from './test-db.js';
import {
  recordAudit,
  RECORDED_ACTIONS,
  storedDetails,
  type AuditActor,
  type AuditEvent,
} from '../audit.js';
import { KEEPS_NAME } from '../audit-log/kept-names.js';
import { auditEvents } from '../schema.js';

const updated = 'person.updated';
const admin = 'admin';
const groupPath = '/IT';
const IDS = [
  'groupId',
  'courseId',
  'mappingId',
  'unitId',
  'orgUnitId',
  'previousOrgUnitId',
  'ruleId',
  'assignmentId',
  'videoId',
  'itemId',
];
const MODULE_COUNTS = [
  'modulesAdded',
  'modulesChanged',
  'modulesRemoved',
  'itemsAdded',
  'itemsChanged',
  'itemsRemoved',
];

let t: OpenTestDb;
let org: string;
let actor: AuditActor;
let target: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  actor = { id: await seedPerson(t.db, org), organisationId: org, requestId: 'req-1' };
  target = await seedPerson(t.db, org);
});

afterAll(async () => {
  await t.close();
});

const record = (event: AuditEvent) => t.db.transaction((tx) => recordAudit(tx, actor, event));
const eventsAbout = (targetId: string) =>
  t.db.select().from(auditEvents).where(eq(auditEvents.targetId, targetId)).orderBy(asWritten);

it('keeps only the details named for the action', async () => {
  const person = await seedPerson(t.db, org);
  const sloppy = { changed: ['email'], email: 'ada@example.test', token: 'secret' };

  await record({ action: updated, targetId: person, details: sloppy } as AuditEvent);

  expect((await eventsAbout(person))[0].details).toEqual({ changed: ['email'] });
});

it('keeps setup field names and drops their values', async () => {
  const details = { changed: ['name', 'signIn'], name: 'Private', signIn: 'company' };
  await record({ action: 'organisation.setup_completed', targetId: org, details } as AuditEvent);
  expect((await eventsAbout(org))[0].details).toEqual({ changed: ['name', 'signIn'] });
});

const email = 'a@b.test';
it.each([
  [
    'an organization name as a changed field',
    { action: 'organisation.setup_completed', details: { changed: ['Private'] } },
  ],
  [
    'an email as a mapping id',
    {
      action: 'role.given',
      details: { role: admin, mappingId: email },
    },
  ],
  [
    'an email as the unit of a role',
    { action: 'unit.role_given', details: { role: 'manager', unitId: email } },
  ],
  [
    'an email as a unit',
    {
      action: 'group_role_mapping.created',
      details: { groupPath, role: admin, orgUnitId: email },
    },
  ],
  [
    'an email as a group path',
    {
      action: 'group_role_mapping.deleted',
      details: { groupPath: email, role: admin, orgUnitId: 'organisation' },
    },
  ],
  ['an email as a role', { action: 'role.given', details: { role: 'ada@example.test' } }],
  ['a value as a changed field', { action: updated, details: { changed: ['Ada L'] } }],
  [
    'a value as a learner field',
    {
      action: 'context_policy.updated',
      details: { allowedFields: [email], previousAllowedFields: [] },
    },
  ],
  ['a unit by its name', { action: 'unit.member_added', details: { unitId: 'Sales' } }],
  ['a name as a count', { action: 'person.imported', details: { added: 'Ada', existing: '0' } }],
  ['a made-up status', { action: 'person.reactivated', details: { status: email } }],
])('refuses %s', async (_what, event) => {
  const person = await seedPerson(t.db, org);

  const reason = await reasonOf(record({ ...event, targetId: person } as AuditEvent));

  expect(reason).toMatch(/audit/i);
  expect(reason).not.toContain('@');
  expect(await eventsAbout(person)).toEqual([]);
});

it('keeps only the names of deleted things, marked lessons and groups of a course, and titles', () => {
  const name = 'Ada Lovelace';
  const role = 'manager';
  const inGroups = ['groups', 'peopleAdded', 'peopleRemoved'];
  const counts = ['added', 'existing', 'people', 'members', 'rows', ...inGroups, ...MODULE_COUNTS];
  const zeros = counts.map((key) => [key, '0']);
  // Everything any record can hold at once, so no action is left out for a missing detail.
  const everything = {
    ...Object.fromEntries(zeros),
    ...{ name, lesson: name, title: name, displayName: name, email: name, groupName: name },
    ...{ courseGroup: name, groupSet: name },
    ...{ role, previousRole: role, groupPath, previousGroupPath: groupPath },
    ...Object.fromEntries(IDS.map((key) => [key, target])),
    ...{ changed: [], allowedFields: [], previousAllowedFields: [] },
    ...{
      filter: 'all',
      kind: 'group',
      due: 'none',
      status: 'invited',
      reason: 'codec',
      provider: 'sample',
    },
    ...{ keptBy: 'rule', version: '1', scormVersion: '1.2', contentType: 'video/mp4' },
  };
  const holding = RECORDED_ACTIONS.filter((action) =>
    JSON.stringify(storedDetails(action, everything)).includes(name),
  );
  const deletions = [...KEEPS_NAME].map((type) => `${type}.deleted`);
  expect(holding.sort()).toEqual(
    [
      ...deletions,
      'course.announcement_added',
      'course.announcement_changed',
      'course.announcement_deleted',
      // The title of the course that the file was of.
      'course.backup_deleted',
      'course.deleted_for_good',
      'enrolment.lesson_mark_removed',
      'enrolment.lesson_marked',
      'course.group_added',
      'course.group_changed',
      'course.group_deleted',
      'course.group_set_added',
      'course.group_set_changed',
      'course.group_set_deleted',
      // Of a file with the people of one group of the course.
      'course.learners_exported',
      'course.term_added',
      'course.term_changed',
      'course.term_deleted',
      'notification.created',
      'notification.reminded',
    ].sort(),
  );
  expect(storedDetails('unit.role_given', everything)).not.toEqual({});
});

it.each(['person.removed', updated, 'group.members_added'])(
  'drops the name of a person a caller passes with %s',
  async (action) => {
    const person = await seedPerson(t.db, org);
    const details = { changed: [], name: 'Ada Lovelace' };
    await record({ action, targetId: person, details } as unknown as AuditEvent);
    expect(JSON.stringify(await eventsAbout(person))).not.toContain('Ada');
  },
);

it('cuts a deleted name to the length a name can have, and refuses none at all', async () => {
  const deleted = (name: string) => {
    const targetId = crypto.randomUUID();
    return { targetId, saved: record({ action: 'unit.deleted', targetId, details: { name } }) };
  };
  const long = deleted('\u{1F4DA}'.repeat(201));
  await long.saved;
  expect(await eventsAbout(long.targetId)).toMatchObject([
    { details: { name: '\u{1F4DA}'.repeat(200) } },
  ]);
  expect(await reasonOf(deleted('').saved)).toMatch(/audit/i);
});
