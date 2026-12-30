import { expect, it } from 'vitest';
import { type ManagerLetter } from '@open-lms/db';
import { managerMessage } from '../manager-message.js';

const links = { url: 'https://lms.test/admin/analytics' };
const letter: ManagerLetter = {
  to: 'ada@example.test',
  name: 'Ada',
  company: { name: 'Acme', slug: null },
  total: 2,
  people: [
    {
      name: 'Mina',
      courses: [
        { title: 'Fire safety', daysLate: 8 },
        { title: 'First aid', daysLate: 1 },
      ],
      moreCourses: 0,
    },
    { name: 'June', courses: [{ title: 'Food safety', daysLate: 4 }], moreCourses: 0 },
  ],
};

/** What the HTML shows, a line for each row or paragraph, with " | " between the cells. */
const seen = (html: string): string =>
  html
    .slice(html.indexOf('<body'))
    .replace(/<\/t[hd]>(?=<t[hd])/g, ' | ')
    .replace(/<[^>]+>/g, '')
    .replaceAll('&nbsp;', ' ');

it('counts each person once, keeps their courses together in order and has one button', () => {
  const { subject, text, html } = managerMessage(letter, links);
  expect(subject).toBe('2 people on your teams are late');
  expect(text).toContain(
    'Hi Ada,\n\n2 people on your teams are late with courses at Acme.\n\nMina\nFire safety · 8 days late\nFirst aid · 1 day late\n\nJune\nFood safety · 4 days late',
  );
  expect(html).toMatch(
    /2 people on your teams are late with courses at <strong[^>]*>Acme<\/strong>\./,
  );
  expect(seen(html)).toContain(
    '\nPerson\nCourse\nLate\n\n\nMina | Fire safety | 8 days\nFirst aid | 1 day\nJune | Food safety | 4 days\n',
  );
  expect(html.match(/href="[^"]+"/g)).toEqual(['href="https://lms.test/admin/analytics"']);
  for (const part of [text, html]) {
    expect(part.match(/Mina/g)).toHaveLength(1);
    expect(part).not.toMatch(/And \d+ more/);
  }
});

it('counts those beyond the first twenty and says how many were left out', () => {
  const people = Array.from({ length: 20 }, (_, n) => ({
    name: `Person ${n + 1}`,
    courses: [{ title: 'First aid', daysLate: 3 }],
    moreCourses: 0,
  }));
  const { subject, text, html } = managerMessage({ ...letter, people, total: 27 }, links);
  expect(subject).toBe('27 people on your teams are late');
  for (const part of [text, html]) {
    expect(part).toMatch(
      /27 people on your teams are late.*Person 20.*And 7 more people.*Open Analytics/s,
    );
  }
});

it('counts the courses of a person that are left out', () => {
  const [mina, june] = letter.people;
  const people = [
    { ...mina, moreCourses: 12 },
    { ...june, moreCourses: 1 },
  ];
  const { text, html } = managerMessage({ ...letter, people, total: 3 }, links);
  expect(text).toMatch(
    /First aid · 1 day late\nAnd 12 more courses\n\nJune\n.*\nAnd 1 more course\n\nAnd 1 more person\n/,
  );
  expect(seen(html)).toMatch(
    /First aid \| 1 day\nAnd 12 more courses\nJune \| .*\nAnd 1 more course\n\s*And 1 more person\n/,
  );
});

it('escapes names and courses and uses the company logo and color', () => {
  const people = [
    {
      name: '<Pat> & Co',
      courses: [{ title: 'Food\r\n<b>science</b>', daysLate: 2 }],
      moreCourses: 0,
    },
  ];
  const { html, text } = managerMessage(
    { ...letter, people, name: '<Ada>', total: 1 },
    {
      ...links,
      logo: { url: 'https://lms.test/logo', width: 300, height: 64 },
      primaryColor: '#7A1F2B',
    },
  );
  expect(html).toContain('<img src="https://lms.test/logo" alt="Acme" width="150" height="32"');
  expect(html).toMatch(/background:#7A1F2B/i);
  expect(html).toContain('Hi &lt;Ada&gt;,');
  expect(html).toContain('&lt;Pat&gt; &amp; Co');
  expect(seen(html)).toContain('&lt;Pat&gt; &amp; Co | Food &lt;b&gt;science&lt;/b&gt; | 2 days');
  expect(text).toContain('<Pat> & Co\nFood <b>science</b> · 2 days late');
});

it.each([null, '   ', 'pat@example.test', 'Pat <pat@example.test>', 'pat＠example.test'])(
  'keeps the courses without showing an address when the learner name is %j',
  (name) => {
    const people = [{ name, courses: [{ title: 'Safety', daysLate: 4 }], moreCourses: 0 }];
    const { text, html } = managerMessage({ ...letter, total: 1, people }, links);
    expect(text).toContain('Learner\nSafety · 4 days late');
    expect(seen(html)).toContain('Learner | Safety | 4 days');
    for (const part of [text, html]) {
      expect(part).not.toContain('example.test');
    }
  },
);

it('keeps typed names and titles on one line and removes web addresses', () => {
  const url = 'https://elsewhere.test';
  const company = { name: url, slug: null };
  const people = [
    {
      name: `Kai\r\n${url}`,
      courses: [{ title: `Safety \u202e${url}`, daysLate: 2 }],
      moreCourses: 0,
    },
    { name: url, courses: [{ title: url, daysLate: 1 }], moreCourses: 0 },
  ];
  const { text, html } = managerMessage({ ...letter, name: url, company, people }, links);
  for (const part of [text, html]) {
    expect(part).not.toContain('elsewhere');
    expect(part).toContain('Hi there,');
    expect(part).toContain('your company');
    expect(part).not.toContain('\u202e');
  }
  expect(text).toContain('Kai …\nSafety … · 2 days late\n\nLearner\na course · 1 day late');
  expect(seen(html)).toContain('Kai … | Safety … | 2 days\nLearner | a course | 1 day');
});

it('describes a deadline that passed earlier in this UTC day', () => {
  const people = [{ name: 'Jo', courses: [{ title: 'Art', daysLate: 0 }], moreCourses: 0 }];
  const { text, html } = managerMessage({ ...letter, total: 1, people }, links);
  expect(text).toContain('Jo\nArt · Less than 1 day late');
  expect(seen(html)).toContain('Jo | Art | Less than 1 day');
});

it('leaves names from right to left as they were typed', () => {
  const people = [
    { name: 'ליאור כהן', courses: [{ title: 'السلامة', daysLate: 2 }], moreCourses: 0 },
  ];
  const { text, html } = managerMessage({ ...letter, total: 1, people }, links);
  expect(text).toContain('ליאור כהן\nالسلامة · 2 days late');
  expect(seen(html)).toContain('ליאור כהן | السلامة | 2 days');
});

it('writes the text version as a list, without the table', () => {
  const people = [{ ...letter.people[0], moreCourses: 2 }, letter.people[1]];
  expect(managerMessage({ ...letter, people, total: 3 }, links).text).toBe(`Hi Ada,

3 people on your teams are late with courses at Acme.

Mina
Fire safety · 8 days late
First aid · 1 day late
And 2 more courses

June
Food safety · 4 days late

And 1 more person

Open Analytics:
https://lms.test/admin/analytics

This is an automated message. Please do not reply. You're receiving this because you have an account at Acme.`);
});

it('stays below the 102 KB where Gmail cuts an email off, with full lists and long titles', () => {
  const title = 'Handling customer complaints with care and respect'.repeat(2);
  const courses = Array.from({ length: 5 }, () => ({ title, daysLate: 300 }));
  const people = Array.from({ length: 20 }, () => ({
    name: 'Maximiliana Papadopoulos',
    courses,
    moreCourses: 9,
  }));
  const { html } = managerMessage({ ...letter, people, total: 60 }, links);
  expect(html.match(/scope="row"/g)).toHaveLength(20);
  expect(html.match(/rowspan="6"/g)).toHaveLength(20);
  expect(Buffer.byteLength(html)).toBeLessThan(102_000);
});
