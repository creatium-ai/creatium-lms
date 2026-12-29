import { expect, it } from 'vitest';
import type { OwnSignInAction, OwnSignInLetter } from '@open-lms/db';
import { ownSignInMessage } from '../own-sign-in.js';

const owner = 'learner+account@example.test';
const letter = (action: OwnSignInAction, name = 'Acme'): OwnSignInLetter => ({
  to: owner,
  company: { name, slug: null },
  action,
  changedAt: new Date('2028-01-01T02:02:10+05:30'),
});

it.each([
  ['person.password_created', 'A password was added to your account'],
  ['person.password_changed', 'Your password was changed'],
  ['person.two_step_on', 'Two-step sign-in is on'],
  ['person.two_step_off', 'Two-step sign-in is off'],
  ['person.google_unlinked', 'Google was disconnected from your account'],
] as const)('identifies the change, platform and original time for %s', (action, title) => {
  const mail = ownSignInMessage(letter(action));
  expect(mail.to).toBe(owner);
  expect(mail.automatic).toBe(true);
  expect(mail.subject).toBe(`${title} for the Acme learning platform`);
  const body = mail.html.slice(mail.html.indexOf('<p ')).replace(/<[^>]+>/g, '');
  for (const part of [body, mail.text]) {
    expect(part).toContain(title);
    expect(part).toContain('the Acme learning platform');
    expect(part).toContain('December 31, 2027 at 20:32:10 UTC');
    expect(part).toContain('tell your administrator at once');
    expect(part).toContain('change your password');
    expect(part).toContain('Please do not reply.');
    expect(part).not.toContain(owner);
  }
  expect(mail.html + mail.text).not.toMatch(/<a\b|href\s*=|https?:\/\//i);
});

it.each([
  ['person.password_created', 'still sign in with an emailed code'],
  ['person.two_step_on', 'a code from your authenticator app at each sign-in'],
  ['person.two_step_off', 'no longer asks for a code from an authenticator app'],
  ['person.google_unlinked', 'You can still sign in with your email'],
  ['person.google_unlinked', '“Continue with Google” reconnects your Google account'],
] as const)('explains how to sign in after %s', (action, advice) => {
  const { html, text } = ownSignInMessage(letter(action));
  expect(html).toContain(advice);
  expect(text).toContain(advice);
});

it('uses the company logo and color without linking to anything', () => {
  const { html, text } = ownSignInMessage(letter('person.password_changed'), {
    logo: { url: 'https://lms.test/logo', width: 300, height: 64 },
    color: '#7A1F2B',
  });
  expect(html).toContain('<img src="https://lms.test/logo" alt="Acme" width="150" height="32"');
  expect(html).toContain('class="accent" style="color:#7A1F2B">Acme</strong>');
  expect(html).not.toMatch(/<a\b|href\s*=/i);
  expect(text).not.toContain('https:');
});

it('keeps the company on one line, escapes markup and avoids repeating the platform name', () => {
  const name = 'The <b>Hill</b>\r\n& \u202ELake\u202C learning platform';
  const { subject, html, text } = ownSignInMessage(letter('person.password_changed', name));
  expect(subject).toBe('Your password was changed for The <b>Hill</b> & Lake learning platform');
  expect(text).toContain('for The <b>Hill</b> & Lake learning platform');
  expect(html).toContain('The &lt;b&gt;Hill&lt;/b&gt; &amp; Lake learning platform</strong>');
  expect(html).not.toContain('<b>');
});

it.each([
  'https://elsewhere.test',
  'www.elsewhere.test',
  'Elsewhere elsewhere.test',
  'elsewhere。test',
  'elsewhere．test',
  'help@elsewhere.test',
  'mailto:elsewhere',
  '//elsewhere',
])('keeps a link-like company name out of the whole message (%s)', (name) => {
  const { subject, html, text } = ownSignInMessage(letter('person.password_changed', name));
  expect(subject + html + text).not.toMatch(/elsewhere/i);
  expect(subject).toContain("your company's learning platform");
  expect(text).toContain("your company's learning platform");
  expect(html).toContain('>your company</strong>&#39;s learning platform');
});
