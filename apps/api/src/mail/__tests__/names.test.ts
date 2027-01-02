import { describe, expect, it } from 'vitest';
import { newCoursesMessage, type CourseMailLinks } from '../course-message.js';
import { escapeHtml } from '../escape.js';
import { inviteMessage } from '../invite-message.js';
import { plainName } from '../names.js';
import { reminderMessage } from '../reminder-message.js';

const links: CourseMailLinks = {
  courseUrl: (id) => `https://lms.test/acme/courses/${id}`,
  coursesUrl: 'https://lms.test/acme',
};
const dueAt = new Date('2027-01-12T23:59:59Z');

const inviteFrom = (organisationName: string, inviterName?: string) =>
  inviteMessage({
    organisationName,
    inviterName,
    recipientEmail: 'ada@example.com',
    inviteUrl: 'https://lms.test/invite/q83v',
    expiresInDays: 7,
    joining: { roles: [], secondStep: false, choosesPassword: true },
  });
const letterOf = (title: string, name = 'Ada', company = 'Acme') => ({
  to: 'ada@example.com',
  name,
  company: { name: company, slug: 'acme' },
  courses: [{ id: 'one', title, dueAt, inDays: 1, overdue: false, started: false }],
});
const newCourse = (...of: Parameters<typeof letterOf>) => newCoursesMessage(letterOf(...of), links);
const reminder = (...of: Parameters<typeof letterOf>) => reminderMessage(letterOf(...of), links);

const REAL = [
  ['Booking.com', 'Booking.com'],
  ['J.P. Morgan', 'J.P. Morgan'],
  ['Re:Think', 'Re:Think'],
  ["St. Mary's / North", "St. Mary's / North"],
  ['Node.js/React basics', 'Node.js / React basics'],
  ['What is ASP.NET?', 'What is ASP.NET?'],
  ['24/7 care', '24/7 care'],
  ['علی\u200Cرضا', 'علی\u200Cرضا'],
  ['דנה\u200F Cohen\u200E', 'דנה\u200F Cohen\u200E'],
  ['Sam 👩\u200D💻', 'Sam 👩\u200D💻'],
  ['🎉', '🎉'],
] as const;

describe('a real name', () => {
  it.each(REAL)('%s reads as %s in the subject, the text and the HTML', (typed, shown) => {
    const invite = inviteFrom(typed, typed);
    expect(invite.subject).toBe(`You've been invited to join the ${shown} learning platform`);
    expect(invite.text).toContain(
      `\n\n${shown} invited you to join the ${shown} learning platform.\n`,
    );
    expect(invite.html).toContain(`>${escapeHtml(shown)}</strong> learning platform.`);

    const course = newCourse(typed, typed, typed);
    expect(course.subject).toBe(`You have a new course: ${shown}`);
    expect(course.text).toContain(`Hi ${shown},\n\nYou have a new course at ${shown}.\n`);
    expect(course.html).toContain(`<strong>${escapeHtml(shown)}</strong> · Due`);

    const due = reminder(typed, typed, typed);
    expect(due.subject).toBe(`Due tomorrow: ${shown}`);
    expect(due.text).toContain(`\n\n${shown}\nDue tomorrow`);
    expect(due.html).toContain(`<strong>${escapeHtml(shown)}</strong></p>`);
  });
});

describe('plainName', () => {
  it.each([
    ['Safety at https://elsewhere.test/win today', 'Safety at … today'],
    ['Safety at HTTPS://elsewhere.test', 'Safety at …'],
    ['Safety at https:\\\\elsewhere.test', 'Safety at …'],
    ['Safety (WwW.elsewhere.test)', 'Safety …'],
    ['Safety ｗｗｗ．elsewhere．test', 'Safety …'],
    ['Safety https：／／elsewhere.test', 'Safety …'],
    ['Safety elsewhere.test/win', 'Safety elsewhere.test / win'],
    ['Safety elsewhere。test/win', 'Safety elsewhere。test / win'],
    ['Safety elsewhere.test:8080/win', 'Safety elsewhere.test:8080 / win'],
    ['Safety elsewhere.test?id=1', 'Safety elsewhere.test ? id=1'],
  ])('shows %s as %s', (typed, shown) => {
    expect(plainName(typed)).toBe(shown);
  });

  it.each(['www.elsewhere.test', ' - https://elsewhere.test! ', '(www.a.test) / www.b.test'])(
    'leaves nothing of %s',
    (typed) => {
      expect(plainName(typed)).toBe('');
    },
  );

  it('takes out what turns the text around it', () => {
    expect(plainName('Safety \u202Egnp.exe\u202C \u2066now\u2069')).toBe('Safety gnp.exe now');
  });

  it('keeps it on one line', () => {
    expect(plainName('Acme\r\nBcc: x@example.com')).toBe('Acme Bcc: x@example.com');
  });
});

describe('a name of which nothing is left', () => {
  const NOTHING = 'https://elsewhere.test';

  it('is no name in an invite', () => {
    const { subject, text, html } = inviteFrom(NOTHING, NOTHING);
    expect(subject).toBe("You've been invited to join your company's learning platform");
    expect(text).toContain("\n\nYou've been invited to join your company's learning platform.\n");
    expect(text).toContain('because you were invited to join your company.');
    expect(html).toContain('>your company</strong>&#39;s learning platform.</p>');
    expect(`${subject}${text}${html}`).not.toContain('elsewhere');
  });

  it.each([
    ['new course', newCourse, 'You have a new course: a course'],
    ['due date', reminder, 'Due tomorrow: a course'],
  ])('is no name in the email about a %s', (_what, message, subject) => {
    const mail = message(NOTHING, NOTHING, NOTHING);
    expect(mail.subject).toBe(subject);
    expect(mail.text).toMatch(/^Hi there,/);
    expect(mail.text).toContain(' at your company.');
    expect(`${mail.subject}${mail.text}${mail.html}`).not.toContain('elsewhere');
  });
});
