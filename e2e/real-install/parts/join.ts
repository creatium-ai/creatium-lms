import { expect, type Page } from '@playwright/test';
import { InvitePage } from '../../pages/invite-page';
import { codeIn, inMail } from './mail';

/** Up to the first page after the password. */
export async function signUpWithEmail(page: Page, company: string, email: string): Promise<void> {
  const address = company.toLowerCase().replace(' ', '-');
  await page.goto('/sign-up');
  await page.getByLabel('Company name').fill(company);
  await expect(page.getByText(`localhost:3000/${address}`, { exact: true })).toBeVisible();
  await page.getByLabel('Work email').fill(email);
  await page.getByRole('button', { name: 'Continue' }).click();
  // The sixth digit sends the code by itself.
  await page.getByLabel('Code', { exact: true }).fill(await codeIn(email));
  await page.getByLabel('New password').fill(process.env.PERSON_PASSWORD ?? '');
  await page.getByRole('button', { name: 'Save password' }).click();
}

/** Invites one person and answers the link in their mail. */
export async function inviteByMail(page: Page, email: string, role?: string): Promise<string> {
  const people = new InvitePage(page);
  await page.goto('/admin/people');
  await people.openButton.click();
  await people.emails.fill(email);
  if (role) {
    await people.role.click();
    await people.option(role).click();
  }
  await people.send.click();
  await expect(people.summary).toBeVisible();
  return inMail(email, /http:\/\/localhost:3000\/[\w-]+\/invite\/[\w-]+/);
}
