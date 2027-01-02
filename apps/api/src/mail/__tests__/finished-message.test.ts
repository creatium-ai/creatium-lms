import { expect, it } from 'vitest';
import { type FinishedLetter } from '@open-lms/db';
import { finishedMessage } from '../manager-message.js';

const links = { url: 'https://lms.test/admin/analytics' };
const weekOf = '2026-12-21';
const person = (name: string | null, ...titles: string[]) => ({
  ...{ name, moreCourses: 0, weekOf },
  courses: titles.map((title, at) => ({ title, day: `2026-12-2${at + 2}` })),
});
const letterOf = (people: FinishedLetter['people'], total = people.length): FinishedLetter => ({
  to: 'ada@example.test',
  name: 'Ada',
  company: { name: 'Acme', slug: null },
  ...{ total, people },
});

it('lists who finished which course on which day, as text', () => {
  const people = [person('June', 'Food safety'), person('Mina', 'Fire safety', 'First aid')];
  const { to, subject, text } = finishedMessage(letterOf(people), links);
  expect(to).toBe('ada@example.test');
  expect(subject).toBe('2 people on your teams finished courses');
  expect(text).toBe(`Hi Ada,

2 people on your teams finished courses at Acme in the week of December 21.

June
Food safety · finished Dec 22

Mina
Fire safety · finished Dec 22
First aid · finished Dec 23

Open Analytics:
https://lms.test/admin/analytics

This is an automated message. Please do not reply. You're receiving this because you have an account at Acme.`);
});

it('shows the same in a table with the day in the last column, and one link', () => {
  const { html } = finishedMessage(letterOf([person('June', 'Food safety')]), links);
  expect(html).toMatch(/<th scope="col"[^>]*>Finished<\/th>/);
  expect(html).toMatch(/<th scope="row"[^>]*>June<\/th>/);
  expect(html).toMatch(/>Food safety<\/td><td[^>]*>Dec&nbsp;22<\/td>/);
  expect(html.match(/href="[^"]+"/g)).toEqual(['href="https://lms.test/admin/analytics"']);
});

it('says "a course" for one person with one course only', () => {
  const one = finishedMessage(letterOf([person('June', 'Food safety')]), links);
  expect(one.subject).toBe('1 person on your teams finished a course');
  const two = finishedMessage(letterOf([person('June', 'Food safety', 'First aid')]), links);
  expect(two.subject).toBe('1 person on your teams finished courses');
});

it('says how many people and courses are left out', () => {
  const people = [{ ...person('June', 'Food safety'), moreCourses: 3 }];
  const { text, html } = finishedMessage(letterOf(people, 21), links);
  expect(text).toContain('And 3 more courses\n\nAnd 20 more people\n\nOpen Analytics');
  for (const part of [text, html]) {
    expect(part).toMatch(/And 3 more courses.*And 20 more people.*Open Analytics/s);
  }
});

it('shows names and titles as text, never as HTML, an address or a link', () => {
  const people = [
    person('<Pat> & Co', '<b>Food</b>'),
    person('https://elsewhere.test', 'Safety https://elsewhere.test'),
    person('pat@example.test', 'Art'),
    person(null, 'Art'),
  ];
  const { text, html } = finishedMessage(letterOf(people), links);
  expect(html).toContain('&lt;Pat&gt; &amp; Co');
  expect(html).toContain('&lt;b&gt;Food&lt;/b&gt;');
  expect(text).toContain('<Pat> & Co\n<b>Food</b> · finished Dec 22');
  for (const part of [text, html]) {
    expect(part).not.toContain('elsewhere');
    expect(part).not.toContain('pat@example.test');
    expect(part.match(/Learner/g)).toHaveLength(3);
  }
});
