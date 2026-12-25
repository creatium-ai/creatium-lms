import { expect, test } from '@playwright/test';
import {
  account,
  accountOf,
  byCode,
  byPassword,
  company,
  expectSignedIn,
  googleSays,
  googleSaw,
  inviteLink,
  member,
  newcomer,
  peopleWith,
  signOut,
} from './world';

// Says nothing about Google sign-in: only that this install and the helpers are fit to test it.
test('a code and a password both sign in, and both leave', async ({ page }) => {
  const { email } = newcomer();
  const id = await account(email, { password: true });
  member(company('Ready Works'), email, { status: 'active', account: id });
  await byCode(page, email);
  await expectSignedIn(page);
  expect(await accountOf(page)).toBe(id);
  await signOut(page);
  await byPassword(page, email);
  await expectSignedIn(page);
  expect(await accountOf(page)).toBe(id);
  await expect(page).toHaveURL(/\/learner/);
});

test('an invite opens, and the person waits', async ({ page }) => {
  const { email } = newcomer();
  const at = company('Ready Works');
  await page.goto(inviteLink(at, member(at, email)));
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Ready Works');
  expect(peopleWith(email)).toMatchObject([{ status: 'invited' }]);
});

test('the invented Google is what the browser reaches', async ({ page }) => {
  await googleSays({});
  const before = (await googleSaw()).length;
  const answer = await page.goto('https://accounts.google.com/.well-known/openid-configuration');
  expect(answer?.status()).toBe(200);
  expect((await googleSaw()).length).toBe(before + 1);
});
