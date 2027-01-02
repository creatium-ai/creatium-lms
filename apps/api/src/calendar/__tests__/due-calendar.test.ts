import { type DueCourse, type MyEventRow } from '@open-lms/db';
import { expect, it } from 'vitest';
import { learningCalendar } from '../due-calendar.js';
import { readIcs } from './read-ics.js';

const AT = new Date('2026-12-26T08:00:00Z');
const course = (given: Partial<DueCourse> = {}): DueCourse => ({
  id: 'c0a80101-0000-4000-8000-000000000001',
  title: 'Fire safety',
  dueAt: new Date('2027-01-12T23:59:59.999Z'),
  ...given,
});
const at = (web: string | undefined, ...courses: DueCourse[]) =>
  readIcs(learningCalendar({ courses }, web, AT));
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

const event = (given: Partial<MyEventRow> = {}): MyEventRow => ({
  id: 'c0a80101-0000-4000-8000-000000000003',
  title: 'Town hall',
  allDay: false,
  startsAt: new Date('2027-01-07T15:00:00Z'),
  endsAt: new Date('2027-01-07T16:30:00Z'),
  place: null,
  link: null,
  note: null,
  revision: 0,
  ...given,
});
const readEvent = (given: Partial<MyEventRow>) => {
  const file = learningCalendar({ courses: [course()], events: [event(given)] }, undefined, AT);
  return readIcs(file).entries[1];
};

it('has an event from its start to its end, in UTC, with its place, link and note', () => {
  const given = { place: 'Hall A, 2nd floor', link: 'https://meet.example.test/a;b', note: 'Hi' };
  expect(readEvent(given)).toMatchObject({
    title: 'Town hall',
    start: '20270107T150000Z',
    end: '20270107T163000Z',
    place: given.place,
    url: given.link,
    description: `Hi\n\n${given.link}`,
  });
});

it('has whole days as days, with the end that the next day starts', () => {
  const startsAt = new Date('2027-02-27T00:00:00Z');
  const endsAt = new Date('2027-03-01T00:00:00Z');
  expect(readEvent({ allDay: true, startsAt, endsAt })).toMatchObject({
    start: '20270227',
    end: '20270301',
  });
});

it('says of a changed event that it is the same one, and newer', () => {
  const [before, after] = [readEvent({}), readEvent({ title: 'Later', revision: 1 })];
  expect(after.uid).toBe(before.uid);
  expect([before.revision, after.revision]).toEqual(['0', '1']);
});
