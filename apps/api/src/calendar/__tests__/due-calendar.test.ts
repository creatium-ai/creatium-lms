import { type DueCourse } from '@open-lms/db';
import { expect, it } from 'vitest';
import { dueCalendar } from '../due-calendar.js';
import { readIcs } from './read-ics.js';

const AT = new Date('2026-12-26T08:00:00Z');
const course = (given: Partial<DueCourse> = {}): DueCourse => ({
  id: 'c0a80101-0000-4000-8000-000000000001',
  title: 'Fire safety',
  dueAt: new Date('2027-01-12T23:59:59.999Z'),
  ...given,
});
const at = (web: string | undefined, ...courses: DueCourse[]) =>
  readIcs(dueCalendar(courses, web, AT));
const read = (...courses: DueCourse[]) => at('https://learn.example.test', ...courses).entries;

it('says what is due, on the day the page of the course says, and links to it', () => {
  expect(read(course())).toMatchObject([
    {
      title: 'Due: Fire safety',
      start: '20270112',
      url: 'https://learn.example.test/courses/c0a80101-0000-4000-8000-000000000001',
      description:
        'Open the course: https://learn.example.test/courses/c0a80101-0000-4000-8000-000000000001',
    },
  ]);
});

it('takes the soonest of its own day and that of a learning path', () => {
  const pathDueAt = new Date('2027-01-05T23:59:59.999Z');
  expect(read(course({ pathDueAt }))[0].start).toBe('20270105');
  expect(read(course({ dueAt: null, pathDueAt }))[0].start).toBe('20270105');
});

it('keeps the id of an entry when the date or the title changes, so it moves', () => {
  const [before] = read(course());
  const [after] = read(course({ title: 'New', dueAt: new Date('2027-02-01T00:00:00Z') }));
  expect(after.start).toBe('20270201');
  expect(after.uid).toBe(before.uid);
});

it('gives every course an entry of its own', () => {
  const uids = read(course(), course({ id: 'c0a80101-0000-4000-8000-000000000002' })).map(
    ({ uid }) => uid,
  );
  expect(new Set(uids).size).toBe(2);
});

it('leaves the link out where the install does not know its address', () => {
  const [entry] = at(undefined, course()).entries;
  expect(entry).not.toHaveProperty('url');
  expect(entry).not.toHaveProperty('description');
});
