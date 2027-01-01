import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { COURSES } from '../../../mock-api/courses-data';
import { LearnerPage } from '../../../pages/learner-page';

const TITLE = 'Handling price objections';
const SAVE = 'Save changes';

async function openTab(page: Page, name: RegExp | string) {
  await page.goto(`/admin/courses/${COURSES.link}`);
  await page.getByRole('tab', { name }).click();
}

/** Offers the course, and then sets how people join it. */
async function offer(page: Page, set: (card: ReturnType<Page['getByRole']>) => Promise<void>) {
  await openTab(page, 'Details');
  const card = page.getByRole('group', { name: 'How people join' });
  await expect(card).toHaveCount(0);
  await page.getByRole('switch', { name: 'Let people enroll themselves' }).click();
  await page.getByRole('button', { name: SAVE }).click();
  await set(card);
  await card.getByRole('button', { name: SAVE }).click();
  await expect(card.getByText('Saved.')).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'pics/1-rules.png' });
}

test('a learner asks for a course and has it once an admin approves', async ({
  page,
  signInAs,
}) => {
  const learner = new LearnerPage(page);
  await signInAs('admin');
  await offer(page, (card) => card.getByRole('radio', { name: 'Ask first' }).click());

  await signInAs('new-learner');
  await learner.open();
  const row = learner.row(TITLE);
  await row.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'pics/2-ask.png' });
  await row.getByRole('button', { name: `Ask to join ${TITLE}` }).click();
  await expect(row.getByRole('button')).toHaveText('Requested');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'pics/3-requested.png' });
  await expectNoHorizontalOverflow(page);
  // One touch does not take it back.
  await row.getByRole('button').click();
  await expect(row.getByRole('button')).toHaveText('Take back?');
  await row.getByRole('button').click();
  await expect(row.getByRole('button')).toHaveText('Ask to join');
  await row.getByRole('button').click();
  await expect(row.getByRole('button')).toHaveText('Requested');

  await signInAs('admin');
  await openTab(page, /^People/);
  const requests = page.getByRole('region', { name: 'Requests (1)' });
  await expect(requests).toContainText('Sam Osei');
  await expectNoHorizontalOverflow(page);
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'pics/4-people.png', fullPage: true });
  await requests.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('1 person enrolled.')).toBeVisible();
  await expect(requests).toHaveCount(0);

  await signInAs('new-learner');
  await learner.open();
  await expect(learner.courseLink(TITLE)).toBeVisible();
});

test('a learner waits for a place, and gets it when there is one more', async ({
  page,
  signInAs,
}) => {
  const learner = new LearnerPage(page);
  await signInAs('admin');
  await offer(page, (card) => card.getByRole('textbox', { name: 'Places' }).fill('1'));

  await signInAs('new-learner');
  await learner.open();
  await learner.button(`Enroll in ${TITLE}`).click();
  await expect(learner.courseLink(TITLE)).toBeVisible();

  await signInAs('video-learner');
  await learner.open();
  const row = learner.row(TITLE);
  await row.getByRole('button', { name: `Join the waitlist for ${TITLE}` }).click();
  await expect(row.getByRole('button')).toHaveText('On the waitlist');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'pics/5-waiting.png' });

  await signInAs('admin');
  await openTab(page, 'Details');
  const card = page.getByRole('group', { name: 'How people join' });
  await expect(card).toContainText('1 of 1 taken');
  await openTab(page, /^People/);
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'pics/6-waitlist.png', fullPage: true });
  await openTab(page, 'Details');
  await card.getByRole('textbox', { name: 'Places' }).fill('2');
  await card.getByRole('button', { name: SAVE }).click();
  await expect(card).toContainText('2 of 2 taken');

  await signInAs('video-learner');
  await learner.open();
  await expect(learner.courseLink(TITLE)).toBeVisible();
});
