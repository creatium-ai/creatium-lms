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

it('counts each person once, keeps their courses together in order and has one button', () => {
  const { subject, text, html } = managerMessage(letter, links);
  expect(subject).toBe('2 people on your teams are late');
  expect(text).toContain(
    'Hi Ada,\n\n2 people on your teams are late with courses at Acme.\n\nMina\nFire safety · 8 days late\nFirst aid · 1 day late\n\nJune\nFood safety · 4 days late',
  );
  expect(html).toMatch(
    /2 people on your teams are late with courses at <strong[^>]*>Acme<\/strong>\./,
  );
  expect(html).toMatch(
    /Mina.*Fire safety · 8 days late.*First aid · 1 day late.*June.*Food safety · 4 days late/s,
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
  for (const part of [text, html]) {
    expect(part).toMatch(
      /First aid · 1 day late(\n|<br>)And 12 more courses.*June.*And 1 more course\b.*And 1 more person/s,
    );
  }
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
  expect(html).toContain('Food &lt;b&gt;science&lt;/b&gt; · 2 days late');
  expect(text).toContain('<Pat> & Co\nFood <b>science</b> · 2 days late');
});

it.each([null, '   ', 'pat@example.test', 'Pat <pat@example.test>', 'pat＠example.test'])(
  'keeps the courses without showing an address when the learner name is %j',
  (name) => {
    const people = [{ name, courses: [{ title: 'Safety', daysLate: 4 }], moreCourses: 0 }];
    const { text, html } = managerMessage({ ...letter, total: 1, people }, links);
    for (const part of [text, html]) {
      expect(part).toMatch(/Learner.*Safety · 4 days late/s);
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
    expect(part).toMatch(/Kai ….*Safety … · 2 days late.*Learner.*a course · 1 day late/s);
    expect(part).toContain('your company');
  }
});

it('describes a deadline that passed earlier in this UTC day', () => {
  const people = [{ name: 'Jo', courses: [{ title: 'Art', daysLate: 0 }], moreCourses: 0 }];
  const { text, html } = managerMessage({ ...letter, total: 1, people }, links);
  for (const part of [text, html]) {
    expect(part).toContain('Art · Less than 1 day late');
  }
});
