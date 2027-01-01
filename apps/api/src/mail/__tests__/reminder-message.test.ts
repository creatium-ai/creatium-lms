import { describe, expect, it } from 'vitest';
import { type DueLetter } from '@open-lms/db';
import { type CourseMailLinks } from '../course-message.js';
import { reminderMessage } from '../reminder-message.js';

const links: CourseMailLinks = {
  courseUrl: (id) => `https://lms.test/acme/courses/${id}`,
  coursesUrl: 'https://lms.test/acme',
};
const course = (id: string, inDays: number, title = `Course ${id}`) => ({
  ...{ id, title, inDays },
  overdue: inDays < 0,
  started: false,
  dueAt: new Date('2027-01-12T23:59:59Z'),
});
const letter = (courses: DueLetter['courses'], changes = {}): DueLetter => ({
  to: 'ada@example.com',
  name: 'Ada',
  company: { name: 'Acme', slug: 'acme' },
  courses,
  ...changes,
});
const HOSTILE = '<img src=x onerror=alert(1)> & "Sons"';

describe('a reminder of one course', () => {
  it.each([
    [60, 'Due in 60 days'],
    [7, 'Due in 7 days'],
    [2, 'Due in 2 days'],
    [1, 'Due tomorrow'],
    [0, 'Due today'],
    [-1, 'Was due yesterday'],
    [-2, '2 days late'],
    [-7, '7 days late'],
  ])('%i days from its due date says: %s', (inDays, words) => {
    const mail = reminderMessage(letter([course('one', inDays)]), links);
    expect(mail.subject).toBe(`${words}: Course one`);
    expect(mail.text).toContain(`\n${words} · January 12, 2027\n`);
    expect(mail.html).toContain(`>${words} · January 12, 2027</p>`);
  });

  it('leads to the course', () => {
    const mail = reminderMessage(letter([course('one', 7)]), links);
    expect(mail.to).toBe('ada@example.com');
    expect(mail.text).toBe(`Hi Ada,

You have a course to complete at Acme.

Course one
Due in 7 days · January 12, 2027
Start:
https://lms.test/acme/courses/one

This is an automated message. Please do not reply. You're receiving this because you have an account at Acme.`);
    expect(mail.html).toContain('href="https://lms.test/acme/courses/one" class="button"');
  });

  it('has the logo and color of the company', () => {
    const look = {
      logo: { url: 'https://lms.test/logo', width: 300, height: 64 },
      primaryColor: '#7A1F2B',
    };
    const { html } = reminderMessage(letter([course('one', 7)]), { ...links, ...look });
    expect(html).toContain('<img src="https://lms.test/logo" alt="Acme"');
    expect(html).toMatch(/background:#7A1F2B/i);
  });
});

describe('a deadline that passed earlier today', () => {
  const late = { ...course('early', 0), dueAt: new Date('2027-01-12T09:00:00Z'), overdue: true };

  it('names a missed deadline after a delay in delivery', () => {
    const mail = reminderMessage(letter([late]), links);
    expect(mail.subject).toBe('Was due earlier today: Course early');
    for (const part of [mail.text, mail.html]) {
      expect(part).toContain('Was due earlier today · January 12, 2027');
    }
  });

  it('counts it as late without marking a later course on the same day late', () => {
    const mail = reminderMessage(letter([late, course('later', 0)]), links);
    expect(mail.subject).toBe('You have 2 courses due soon or late');
    for (const part of [mail.text, mail.html.replace(/<[^>]+>/g, '')]) {
      expect(part).toMatch(/Course early\s+Was due earlier today/);
      expect(part).toMatch(/Course later\s+Due today/);
    }
    expect(reminderMessage(letter([course('yesterday', -1), late]), links).subject).toBe(
      'You have 2 late courses',
    );
  });
});

describe('a reminder of several', () => {
  it('distinguishes yesterday from today across New Year in the subject and both parts', () => {
    const courses = [
      { ...course('today', 0), dueAt: new Date('2029-01-01T00:00:00Z') },
      { ...course('late', -1), dueAt: new Date('2028-12-31T23:59:59Z') },
    ];
    const { subject, text, html } = reminderMessage(letter(courses), links);
    expect(subject).toBe('You have 2 courses due soon or late');
    for (const part of [text, html.replace(/<[^>]+>/g, '')]) {
      expect(part).toMatch(/Course late\s+Was due yesterday · December 31, 2028/);
      expect(part).toMatch(/Course today\s+Due today · January 1, 2029/);
    }
  });

  it('keeps the most overdue course even when it comes after ten less urgent ones', () => {
    const later = Array.from({ length: 10 }, (_, n) => course(`later-${n}`, n + 1));
    const { text, html } = reminderMessage(letter([...later, course('urgent', -2)]), links);
    for (const part of [text, html]) {
      expect(part).toContain(links.courseUrl('urgent'));
      expect(part).not.toContain('later-9');
      expect(part).toContain('And 1 more');
    }
  });

  it('counts a course due today even when the visible ten are all late', () => {
    const late = Array.from({ length: 10 }, (_, n) => course(`late-${n}`, -1));
    const { subject, html, text } = reminderMessage(letter([...late, course('today', 0)]), links);
    expect(subject).toBe('You have 11 courses due soon or late');
    expect(html).toContain('You have 11 courses to complete');
    expect(text).toContain('You have 11 courses to complete');
  });

  it.each([
    [[1, 7], 'You have 2 courses due soon'],
    [[-7, -1], 'You have 2 late courses'],
    [[-7, 1, 7], 'You have 3 courses due soon or late'],
  ])('%j says: %s', (days, subject) => {
    const courses = days.map((inDays, n) => course(`n${n}`, inDays));
    expect(reminderMessage(letter(courses), links).subject).toBe(subject);
  });

  it('puts the late course first with one primary action and links to the rest', () => {
    const { html, text } = reminderMessage(
      letter([course('a', 7), { ...course('b', -1), started: true }]),
      links,
    );
    const buttons = [...html.matchAll(/href="([^"]+)" class="button"/g)].map(([, url]) => url);
    expect(buttons).toEqual(['https://lms.test/acme/courses/b']);
    expect(html).toContain('href="https://lms.test/acme/courses/a" class="accent"');
    expect(html).toContain('>Continue</a>');
    expect(text).toContain('Continue:\nhttps://lms.test/acme/courses/b');
    expect(text).toContain('Start:\nhttps://lms.test/acme/courses/a');
    expect(text).toContain('You have 2 courses to complete at Acme.');
    expect(text.indexOf('Course b')).toBeLessThan(text.indexOf('Course a'));
  });

  it('cuts a long list, and leads to all of them', () => {
    const courses = Array.from({ length: 13 }, (_unused, n) => course(`n${n}`, 1));
    const { text, html } = reminderMessage(letter(courses), links);
    expect(text).toContain('Course n9\n');
    expect(text).not.toContain('Course n10');
    expect(text).toContain(
      'And 3 more\nAlso due soon or late\nOpen my courses:\nhttps://lms.test/acme\n',
    );
    expect(html.match(/class="button"/g)).toHaveLength(1);
    expect(html).toContain('>Open my courses</a>');
  });
});

it('shows what people typed as text, and on one line', () => {
  const { subject, html } = reminderMessage(
    letter([course('one', 1, `Safety\r\nBcc: x@example.com ${HOSTILE}`)], {
      name: HOSTILE,
      company: { name: HOSTILE, slug: null },
    }),
    links,
  );
  expect(html).not.toContain('<img');
  expect(
    html.split('&lt;img src=x onerror=alert(1)&gt; &amp; &quot;Sons&quot;').length,
  ).toBeGreaterThan(4);
  expect(subject).not.toMatch(/[\r\n]/);
});
