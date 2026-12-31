import { expect, it } from 'vitest';
import { OWN_SIGN_IN } from '@open-lms/db';
import { fakeMailer } from '../../mail/mailer.js';
import { queueMail } from '../writers.js';

it('without a web address every kind waits for it, except those about a sign-in', () => {
  const all = Object.keys(queueMail(fakeMailer(), 'https://learn.example.test').writers);
  const { writers, needLinks = [], fill } = queueMail(fakeMailer(), undefined);
  expect(Object.keys(writers)).toEqual([OWN_SIGN_IN]);
  expect([...Object.keys(writers), ...needLinks].sort()).toEqual(all.sort());
  expect(fill).toBeUndefined();
});
