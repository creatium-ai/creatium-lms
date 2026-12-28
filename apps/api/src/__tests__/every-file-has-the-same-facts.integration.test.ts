import {
  type AuditEvent,
  type AuditEventsPage,
  type Course,
  ImportCheckResponse,
  ImportResponse,
  type Person,
} from '@open-lms/contracts';
import { addSampleCourse } from '@open-lms/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { toCsv } from '../http/csv.js';
import { type Company, openCompany, sure } from './every-file/company.js';
import { rowsIn } from './every-file/spreadsheet.js';
import { type Actor } from './world.js';

/*
 * What a file says is what the page and the API say, and a file of the LMS that can be brought in
 * makes the same again.
 */

let c: Company;
beforeAll(async () => {
  c = await openCompany();
}, 120_000);
afterAll(() => c.close());

describe('the audit log as a file', () => {
  const PAGE = 100;
  /** Every record of the list, page after page. */
  async function listed(query: Record<string, string>): Promise<AuditEvent[]> {
    const events: AuditEvent[] = [];
    let cursor: string | null = '';
    while (cursor !== null) {
      const asked = { ...query, limit: String(PAGE), ...(cursor && { cursor }) };
      const page: AuditEventsPage = await sure(
        c.admin,
        'get',
        `/audit-events?${new URLSearchParams(asked)}`,
      );
      events.push(...page.items);
      cursor = page.nextCursor;
    }
    return events;
  }

  const valuesOf = (details: AuditEvent['details']) =>
    Object.entries(details).map(([name, value]) => `${name}: ${[value].flat().join(', ')}`);

  it.each<[string, () => Record<string, string>]>([
    ['everything', () => ({})],
    ['one kind of action', () => ({ action: 'course.published' })],
    [
      'what was done to one person',
      () => ({ subjectType: 'person', subjectId: c.named.commas.person }),
    ],
    ['what one person did', () => ({ actorId: c.admin.id })],
  ])('has the records of the page, for %s', async (_, query) => {
    const events = await listed(query());
    expect(events.length).toBeGreaterThan(0);
    const { text } = await c.admin.call(
      'get',
      `/audit-events/export?${new URLSearchParams(query())}`,
    );
    const facts = rowsIn(text).map((row) => [
      ...[row['Time (UTC)'], row['Who id'], row['Who type'], row.Action],
      ...[row['What id'], row['What type'], row.Details, row['Request id']],
    ]);
    expect(facts).toEqual(
      events.map(({ at, actor, action, subject, details, requestId }) => [
        ...[at, actor?.id, actor?.type, action],
        ...[subject.id, subject.type, valuesOf(details).join('; '), requestId],
      ]),
    );
  });
});

describe('the lines an import left out', () => {
  const HEAD = ['line', 'reason', 'name', 'email', 'team', 'role'];
  const PEOPLE = [
    ['Santos, Maria', 'maria at example'],
    ['Zoë "Zo" 李', 'zoe at example'],
  ];
  const send = async <T>(path: string, rows: string[][], by: Actor): Promise<T> => {
    const { status, body, text } = await by.upload(
      path,
      Buffer.from(toCsv(HEAD, rows)),
      'text/csv',
      'post',
    );
    expect(status, text).toBe(200);
    return body as T;
  };

  it('can be mended and brought in as they are, each person once', async () => {
    const lines = PEOPLE.map(([name, email]) => ['', '', name, email, '', 'Learner']);
    const { rows } = ImportCheckResponse.parse(await send('/people/import/check', lines, c.admin));
    const leftOut = rows.map(({ line, reason, displayName, email, team, role }) => [
      ...[String(line), reason ?? '', displayName, email, team, role],
    ]);
    expect(leftOut).toHaveLength(PEOPLE.length);

    const mended = leftOut.map((cells) =>
      cells.map((cell) => cell.replace(' at example', '@example.test')),
    );
    const bringIn = async () =>
      ImportResponse.parse(await send('/people/import', mended, c.admin)).added;
    expect([await bringIn(), await bringIn()]).toEqual([PEOPLE.length, 0]);
    for (const [name, email] of PEOPLE) {
      const address = email.replace(' at ', '@').replace('example', 'example.test');
      const query = new URLSearchParams({ q: address });
      const { items } = await sure<{ items: Person[] }>(c.admin, 'get', `/people?${query}`);
      expect(items.map(({ displayName }) => displayName)).toEqual([name]);
    }
  });
});

describe('a course as a file', () => {
  const actor = () => ({ type: 'person', id: c.admin.id, organisationId: c.org }) as const;
  const COURSES: Record<string, () => Promise<string>> = {
    'the sample course': async () =>
      (await addSampleCourse(c.db, actor(), 'https://lms.example.test/sample')).id,
    'a draft with nothing in it': async () =>
      (await sure<Course>(c.admin, 'post', '/courses', { title: 'Later' })).id,
    'a course of every kind of lesson': () => c.wholeCourse(c.admin),
  };

  it.each(Object.entries(COURSES))('comes back as the same file: %s', async (_, make) => {
    const zip = await c.download(c.admin, await make());
    const { course } = await c.bringIn(c.admin, zip);
    expect((await c.download(c.admin, course.id)).equals(zip)).toBe(true);
  });
});
