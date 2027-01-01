import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { atEverySize } from '../../../helpers/every-size';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { LearnerPage } from '../../../pages/learner-page';

test.skip(noMockApi, 'signs in through the mock API');

const TITLE = 'Handling price objections';
const SAVE = 'Save changes';
const INBOX = '/learner/notifications';

/** Offers the course to people who ask first. */
async function offer(page: Page): Promise<void> {
  await page.goto(`/admin/courses/${COURSES.link}`);
  await page.getByRole('tab', { name: 'Details' }).click();
  await page.getByRole('switch', { name: 'Let people enroll themselves' }).click();
  await page.getByRole('button', { name: SAVE }).click();
  const card = page.getByRole('group', { name: 'How people join' });
  await card.getByRole('radio', { name: 'Ask first' }).click();
  await card.getByRole('button', { name: SAVE }).click();
  await expect(card.getByText('Saved.')).toBeVisible();
}

async function ask(page: Page): Promise<void> {
  await page.goto('/courses');
  const row = new LearnerPage(page).row(TITLE);
  await row.getByRole('button', { name: `Ask to join ${TITLE}` }).click();
  await expect(row.getByRole('button')).toHaveText('Requested');
}

test('a direct manager answers what somebody on their team asks for', async ({
  page,
  signInAs,
}) => {
  test.slow();
  await signInAs('it-admin');
  await offer(page);
  await page.goto('/admin/settings/general');
  const manager = page.getByRole('switch', { name: 'Direct managers answer course requests' });
  await expect(manager).not.toBeChecked();
  await manager.click();
  await expect(page.getByText('Saving…')).toHaveCount(0);
  await page.reload();
  await expect(manager).toBeChecked();
  await expectNoA11yViolations(page);

  await signInAs('new-learner');
  await ask(page);

  await signInAs('video-learner');
  await page.goto(INBOX);
  const requests = page.getByRole('region', { name: 'Requests from your team' });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(requests).toHaveCount(0);

  await signInAs('learner');
  await page.goto(INBOX);
  await expect(requests).toContainText(TITLE);
  await atEverySize(page, () => expectNoHorizontalOverflow(page));
  await expectNoA11yViolations(page);
  await requests.getByRole('button', { name: 'Decline Sam Osei' }).click();
  await requests.getByRole('textbox', { name: 'Reason' }).fill('Next month.');
  await expectNoHorizontalOverflow(page);
  await requests.getByRole('button', { name: 'Cancel' }).click();
  await requests.getByRole('button', { name: 'Approve Sam Osei' }).click();
  await expect(page.getByText('Sam Osei is enrolled.')).toBeVisible();

  await signInAs('new-learner');
  const learner = new LearnerPage(page);
  await learner.open();
  await expect(learner.courseLink(TITLE)).toBeVisible();
});
