import { CALENDAR_IMPORT_LIMITS, CalendarImportCheck } from '@open-lms/contracts';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { seedPrincipal } from '../../__tests__/people.js';
import { signedInAs, testApp } from '../../__tests__/test-app.js';
import { type Principal } from '../../auth/principal.js';
import { registerCompanyCalendarRoutes } from '../my-calendar.js';

const IMPORT = '/calendar-events/import';
const CHECK = `${IMPORT}/check`;
const ZONE = { timeZone: 'Europe/Berlin' };

let t: OpenTestDb;
let org: string;
let admin: Principal;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedPrincipal(t, org, 'it_admin');
});

const as = (who: Principal) =>
  request(
    testApp((api) => {
      registerCompanyCalendarRoutes(api, () => t.db);
    }, signedInAs(who)).app,
  );
const fileOf = (title: string, day = '20350107') =>
  [
    ...['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:a', `SUMMARY:${title}`],
    ...[`DTSTART;VALUE=DATE:${day}`, 'END:VEVENT', 'END:VCALENDAR'],
  ].join('\r\n');
const send = (path: string, query: object, file: string | Buffer, who = admin) =>
  as(who).post(path).query(query).set('content-type', 'text/calendar').send(file);
const check = async (file: string) =>
  CalendarImportCheck.parse((await send(CHECK, ZONE, file).expect(200)).body);
const save = (file: string, seen: string, who = admin) =>
  send(IMPORT, { ...ZONE, seen, audience: '{"kind":"everyone"}' }, file, who);
const list = async () => (await as(admin).get('/calendar-events').expect(200)).body.items;
const paths = ({ body }: request.Response): string[] =>
  (body.error.details ?? []).map(({ path }: { path: string }) => path);

it('shows what a file brings, brings it, and finds nothing new in it after that', async () => {
  const seen = await check(fileOf('Town hall'));
  expect(seen).toMatchObject({
    counts: { new: 1, changed: 0, gone: 0, same: 0 },
    items: [{ state: 'new', title: 'Town hall', allDay: true }],
  });
  expect(await list()).toEqual([]);
  const { body } = await save(fileOf('Town hall'), seen.key).expect(200);
  expect(body).toEqual({ new: 1, changed: 0, gone: 0 });
  expect(await list()).toMatchObject([{ title: 'Town hall', audience: { kind: 'everyone' } }]);
  expect((await check(fileOf('Town hall'))).counts).toMatchObject({ new: 0, same: 1 });
});

it('does nothing that was not shown first', async () => {
  const { key } = await check(fileOf('Town hall'));
  const other = await save(fileOf('Something else'), key).expect(409);
  expect(paths(other)).toEqual(['query.seen']);
  expect(await list()).toEqual([]);
});

it('says what is wrong with a file', async () => {
  const bad = Buffer.from([0x42, 0xff, 0xfe]);
  expect(paths(await send(CHECK, ZONE, bad).expect(400))).toEqual(['file.not_calendar']);
  const large = Buffer.alloc(CALENDAR_IMPORT_LIMITS.bytes + 1, 'a');
  await send(CHECK, ZONE, large).expect(413);
});

it('is for those who plan for everybody', async () => {
  const author = await seedPrincipal(t, org, 'author');
  await send(CHECK, ZONE, fileOf('Town hall'), author).expect(403);
  await save(fileOf('Town hall'), '0'.repeat(64), author).expect(403);
});
