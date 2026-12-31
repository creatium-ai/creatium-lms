import { describe, expect, it } from 'vitest';
import { type CourseLetter } from '@open-lms/db';
import { newCoursesMessage, type CourseMailLinks } from '../course-message.js';

const links: CourseMailLinks = {
  courseUrl: (id) => `https://lms.test/acme/courses/${id}`,
  coursesUrl: 'https://lms.test/acme',
};
const course = (id: string, changes = {}) => ({
  id,
  title: `Course ${id}`,
  dueAt: null,
  ...changes,
});
const letter = (changes: Partial<CourseLetter> = {}): CourseLetter => ({
  to: 'ada@example.com',
  name: 'Ada',
  company: { name: 'Acme', slug: 'acme' },
  courses: [course('one')],
  ...changes,
});
const HOSTILE = '<img src=x onerror=alert(1)> & "Sons"';

describe('the email about one new course', () => {
  it('names the course in the subject and leads to it', () => {
    const mail = newCoursesMessage(letter(), links);
    expect(mail).toMatchObject({
      to: 'ada@example.com',
      subject: 'You have a new course: Course one',
    });
    expect(mail.text).toBe(`Hi Ada,

You have a new course at Acme.

Course one

Open the course:
https://lms.test/acme/courses/one

This is an automated message. Please do not reply. You're receiving this because you have an account at Acme.`);
    expect(mail.html).toContain('href="https://lms.test/acme/courses/one" class="button"');
  });

  it('says the day it is due, the same for everyone', () => {
    const dueAt = new Date('2027-01-12T23:59:59Z');
    const mail = newCoursesMessage(letter({ courses: [course('one', { dueAt })] }), links);
    expect(mail.text).toContain('Course one · Due January 12, 2027\n');
    expect(mail.html).toContain(' · Due January 12, 2027</p>');
  });

  it('greets somebody without a name', () => {
    expect(newCoursesMessage(letter({ name: null }), links).text).toMatch(/^Hi there,/);
  });

  it('uses a large button and a fallback link to the same course', () => {
    const { html } = newCoursesMessage(letter(), links);
    const url = links.courseUrl('one');
    const [cell, link] = html.split(`<a href="${url}" class="button"`);
    const style = link.split('>')[0];

    expect(cell).toMatch(/<td [^>]*border-radius:12px[^>]*>$/);
    expect(style).toContain('line-height:48px');
    expect(style).toContain('border-radius:12px');
    expect(html).toContain(`<a href="${url}" class="accent"`);
  });

  it('has the logo and color of the company', () => {
    const { html } = newCoursesMessage(letter(), {
      ...links,
      logo: { url: 'https://lms.test/logo', width: 300, height: 64 },
      primaryColor: '#7A1F2B',
    });
    expect(html).toContain('<img src="https://lms.test/logo" alt="Acme"');
    expect(html).toMatch(/background:#7A1F2B/i);
  });
});

describe('the email about several', () => {
  it('pairs each course with its own UTC deadline and leaves an optional course undated', () => {
    const courses = [
      course('Basics', { dueAt: new Date('2028-03-01T00:30:00+01:00') }),
      course('Practice', { dueAt: new Date('2028-02-29T23:30:00-01:00') }),
      course('Reference'),
    ];
    const { text, html } = newCoursesMessage(letter({ courses }), links);
    for (const part of [text, html.replace(/<[^>]+>/g, '')]) {
      expect(part).toContain('Course Basics · Due February 29, 2028');
      expect(part).toContain('Course Practice · Due March 1, 2028');
      expect(part).not.toContain('Course Reference · Due');
    }
  });

  it('names them and has one button, to all of them', () => {
    const { subject, text, html } = newCoursesMessage(
      letter({ courses: [course('one'), course('two')] }),
      links,
    );
    expect(subject).toBe('You have 2 new courses');
    expect(text).toContain('You have 2 new courses at Acme.\n\nCourse one\n\nCourse two\n');
    expect(text).toContain('Open my courses:\nhttps://lms.test/acme\n');
    expect(html).toContain('href="https://lms.test/acme" class="button"');
    expect(html).not.toContain('/courses/one');
  });

  it('cuts a long list', () => {
    const courses = Array.from({ length: 13 }, (_unused, n) => course(`n${n}`));
    const { text } = newCoursesMessage(letter({ courses }), links);
    expect(text).toContain('Course n9\n');
    expect(text).not.toContain('Course n10');
    expect(text).toContain('And 3 more.');
  });
});

it('shows what people typed as text, and on one line', () => {
  const { subject, html } = newCoursesMessage(
    letter({
      name: HOSTILE,
      company: { name: HOSTILE, slug: null },
      courses: [course('one', { title: `Safety\r\nBcc: x@example.com ${HOSTILE}` })],
    }),
    links,
  );
  expect(html).not.toContain('<img');
  expect(
    html.split('&lt;img src=x onerror=alert(1)&gt; &amp; &quot;Sons&quot;').length,
  ).toBeGreaterThan(4);
  expect(subject).not.toMatch(/[\r\n]/);
});
