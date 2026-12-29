import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MyCourse } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { type cmi5, type xapi } from '@open-lms/standards';
import { openPlayerWorld, type PlayerWorld } from '../../../scorm/__tests__/player-world.js';
import {
  type Au,
  COMPLETED,
  PASSED,
  type Seat,
  seat,
  seatOn,
  start,
} from '../../__tests__/cmi5-world.js';

const { cmi5Packages, cmi5Registrations, xapiStatements } = schema;
const BASE = 'https://courses.example.org/cmi5/ropes';

let w: PlayerWorld;
beforeAll(async () => {
  w = await openPlayerWorld();
});
afterAll(() => w.close());

const words = (title: string) =>
  `<title><langstring lang="en">${title}</langstring></title>
   <description><langstring lang="en">About it</langstring></description>`;
const unit = (moveOn: string, more = '') =>
  `<au id="${BASE}/unit" ${moveOn && `moveOn="${moveOn}"`} ${more}>${words('Knots')}
    <url>index.html</url></au>`;
const block = (id: string, inner: string) =>
  `<block id="${BASE}/${id}">${words(id)}${inner}</block>`;
const course = (inner: string, before = '') => `<?xml version="1.0"?>
<courseStructure xmlns="https://w3id.org/xapi/profiles/cmi5/v1/CourseStructure.xsd">
  <course id="${BASE}/course">${words('Ropes')}</course>${before}${inner}
</courseStructure>`;
const nested = (moveOn: string) =>
  block('outer', block('middle', block('inner', unit(moveOn, 'masteryScore="0.5"'))));

const objectives = `<objectives><objective id="${BASE}/tie">${words('Tie')}</objective></objectives>`;
const ALL = ['inner', 'middle', 'outer', 'course'];

/** What the course and its blocks were told to be satisfied by now, in that order. */
async function satisfiedOf(au: Au): Promise<string[]> {
  const registration = au.opened.named('registration');
  const [{ record }] = await w.db
    .select()
    .from(cmi5Registrations)
    .where(eq(cmi5Registrations.id, registration));
  const rows = await w.db
    .select()
    .from(xapiStatements)
    .where(eq(xapiStatements.registrationId, registration));
  const said = rows
    .map((row) => row.statement as xapi.Statement)
    .filter(({ verb }) => verb.id.endsWith('/satisfied'));
  const names = new Map(
    said.map(({ object, context }) => [
      (object as xapi.Activity).id,
      context?.contextActivities?.grouping?.[0]?.id?.slice(BASE.length + 1) ?? '',
    ]),
  );
  const { satisfied } = record as cmi5.Cmi5Registration;
  expect(said).toHaveLength(satisfied.length);
  return satisfied.map((id) => names.get(id) ?? '');
}

const stateOf = async ({ learner, courseId }: Seat) =>
  MyCourse.parse((await learner.call('get', `/me/courses/${courseId}`)).body).state;

/** Goes through a course as content does, and says what was satisfied after each step. */
async function played(at: Seat) {
  const au = await start(w, at);
  const steps = [await satisfiedOf(au)];
  for (const said of [
    au.says('initialized'),
    au.sawPage(),
    au.says('completed', COMPLETED),
    au.says('passed', { ...PASSED, score: { scaled: 0.9 } }),
  ]) {
    const mastery = { 'https://w3id.org/xapi/cmi5/context/extensions/masteryscore': 0.5 };
    const extensions = { ...said.context?.extensions, ...mastery };
    const sent = said.result?.success
      ? { ...said, context: { ...said.context, extensions } }
      : said;
    expect((await au.post(sent)).status).toBe(200);
    steps.push(await satisfiedOf(au));
  }
  return { steps, state: await stateOf(at) };
}

describe('a stored course is played by the same rules, whatever its shape', () => {
  it.each([
    ['Completed', [[], [], [], ALL, ALL]],
    ['Passed', [[], [], [], [], ALL]],
    ['CompletedAndPassed', [[], [], [], [], ALL]],
    ['CompletedOrPassed', [[], [], [], ALL, ALL]],
    ['NotApplicable', [ALL, ALL, ALL, ALL, ALL]],
    ['', [ALL, ALL, ALL, ALL, ALL]],
  ])('blocks in blocks around a unit with moveOn "%s"', async (moveOn, steps) => {
    const at = await seatOn(w, course(nested(moveOn)));
    expect((await played(at)).steps).toEqual(steps);
  });

  it.each([
    ['one unit and no block', course(unit('Completed', 'masteryScore="0.5"')), ['course']],
    [
      'one block, objectives beside it',
      course(block('inner', unit('Completed', 'masteryScore="0.5"')), objectives),
      ['inner', 'course'],
    ],
    [
      'a NUL in the name of a block',
      course(nested('Completed').replace('>inner<', '>in\u0000ner<')),
      ALL,
    ],
  ])('%s', async (_, xml, all) => {
    const { steps, state } = await played(await seatOn(w, xml));
    expect(steps).toEqual([[], [], [], all, all]);
    expect(state).toBe('completed');
  });

  it('tells the content all that its unit says', async () => {
    const more = `launchMethod="OwnWindow" masteryScore="0.75"`;
    const extra = '<launchParameters> {"level":"é \\ 1"}</launchParameters><entitlementKey>k-1';
    const xml = course(unit('Passed', more).replace('</au>', `${extra}</entitlementKey></au>`));
    const au = await start(w, await seatOn(w, xml));
    const query = au.state('LMS.LaunchData');
    const { body } = await au.send('get', 'activities/state', { query });
    expect(au.opened.launchMethod).toBe('OwnWindow');
    expect(body).toMatchObject({
      moveOn: 'Passed',
      masteryScore: 0.75,
      launchParameters: expect.stringContaining('{"level":"é \\ 1"}') as string,
      entitlementKey: { courseStructure: 'k-1' },
    });
  });

  it.each([
    ['two units', 2],
    ['its unit gone', 0],
  ])('does not open with %s', async (_, units) => {
    const at = await seat(w);
    const isIts = eq(cmi5Packages.courseId, at.courseId);
    const [{ structure }] = await w.db.select().from(cmi5Packages).where(isIts);
    const whole = structure as cmi5.Cmi5Course;
    const changed = { ...whole, aus: Array.from({ length: units }, () => whole.aus[0]) };
    await w.db.update(cmi5Packages).set({ structure: changed }).where(isIts);
    const answer = await at.learner.call('post', `/me/courses/${at.courseId}/launch`);
    expect(answer.status).toBe(500);
  });
});
