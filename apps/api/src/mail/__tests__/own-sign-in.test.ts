import { expect, it } from 'vitest';
import { ownSignInMessage } from '../own-sign-in.js';

const owner = 'learner+account@example.test';

it('tells the owner that adding a password leaves emailed codes available', () => {
  const { to, html, text } = ownSignInMessage(owner, 'person.password_created');
  expect(to).toBe(owner);
  for (const part of [html, text]) {
    expect(part).toContain('A password was added');
    expect(part).toContain('still sign in with an emailed code');
  }
});

it('warns the owner how to respond to an unexpected password change without a sign-in link', () => {
  const { subject, html, text } = ownSignInMessage(owner, 'person.password_changed');
  expect(subject).toBe('Your password was changed');
  for (const part of [html, text]) {
    expect(part).toContain('tell your administrator at once');
    expect(part).toContain('change your password');
    expect(part).not.toMatch(/href\s*=|https?:\/\//i);
  }
});

it('explains where to get the code for each sign-in after turning on two-step sign-in', () => {
  const { html, text } = ownSignInMessage(owner, 'person.two_step_on');
  for (const part of [html, text]) {
    expect(part).toContain('a code from your authenticator app at each sign-in');
  }
});

it('warns the owner that sign-in no longer requires the authenticator after removal', () => {
  const { html, text } = ownSignInMessage(owner, 'person.two_step_off');
  for (const part of [html, text]) {
    expect(part).toContain('no longer asks for a code from an authenticator app');
  }
});
