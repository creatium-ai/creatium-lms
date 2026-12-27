import { deleteOldCourses } from '@open-lms/db';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { sure } from './same-counts/doings.js';
import { read } from './same-counts/places.js';
import { againNow, itIs, serverStandsIn } from './same-day/clock.js';
import { type Company, newCourse, openCompany } from './same-day/company.js';
import { nameOf, NIGHTS } from './same-day/truth.js';

/*
 * A deleted course can be brought back for 30 days. The list says until when, and the clean-up has
 * to go by the same moment, also on a database whose own clock changes in those days.
 */

const SECOND = 1000;
const DAYS_MS = 30 * 86_400_000;
const plus = (at: string, ms: number): string => new Date(Date.parse(at) + ms).toISOString();

let c: Company;

beforeAll(async () => {
  c = await openCompany('2026-12-31T09:00:00.000Z', []);
}, 120_000);
afterAll(async () => {
  againNow();
  await c.close();
});

const listed = async () =>
  (await read<{ items: { id: string; keptUntil: string }[] }>(c.admin, '/deleted-courses')).items;
const cleanUp = () =>
  deleteOldCourses(c.db, (_, error) => {
    throw error;
  });

it.each(NIGHTS.map((night) => [nameOf(night), night] as const))(
  'is kept until the moment the list says when it is deleted in %s',
  async (_, { at, zone }) => {
    itIs(at);
    await serverStandsIn(c, zone);
    const id = await newCourse(c, `Deleted at ${at}`);
    await sure(c.admin, 'delete', `/courses/${id}`);
    const keptUntil = plus(at, DAYS_MS);
    expect(await listed()).toMatchObject([{ id, keptUntil }]);

    itIs(plus(keptUntil, -SECOND));
    await cleanUp();
    expect(await listed()).toMatchObject([{ id }]);
    itIs(plus(keptUntil, SECOND));
    await cleanUp();
    expect(await listed()).toEqual([]);
  },
);
