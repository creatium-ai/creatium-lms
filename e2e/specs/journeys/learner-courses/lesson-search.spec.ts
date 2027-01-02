import { randomUUID } from 'node:crypto';
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { atEverySize } from '../../../helpers/every-size';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { MOCK_API_PORT } from '../../../mock-api/personas';
import { LearnerPage } from '../../../pages/learner-page';

test.skip(noMockApi, 'signs in through the mock API');

for (const theme of ['atlas', 'paper'] as const) {
  test(`${theme}: finds a word in a written lesson, and opens it`, async ({
    page,
    request,
    signInAs,
  }) => {
    await pickTheme(request, await signInAs('it-admin'), theme);
    await signInAs('modules-learner');
    const learner = new LearnerPage(page);
    await learner.open();
    const lessons = learner.main.getByRole('region', { name: 'In lessons' });
    await learner.main.getByRole('searchbox').fill('discount');
    await expect(lessons.getByRole('listitem')).toHaveCount(1);
    await expect(lessons.locator('mark')).toHaveText('discount');
    await expect(learner.main.getByText('No course or lesson found.')).toHaveCount(0);
    await atEverySize(page, async () => {
      await expect(lessons.getByRole('link')).toBeVisible();
      const course = lessons.getByText('Sales onboarding', { exact: true });
      await expect(course).toBeVisible();
      await expect(course).toHaveCSS('clip-path', 'none');
    });
    await expectNoA11yViolations(page);
    await lessons.getByRole('link', { name: 'Our pricing page' }).press('Enter');
    await expect(page).toHaveURL(/\/courses\/[^/]+\/items\/[^/]+$/);
  });
}

test('a notification and a policy with the word are under the lessons', async ({
  page,
  request,
  signInAs,
}) => {
  const headers = { authorization: `Bearer ${await signInAs('it-admin')}` };
  const api = `http://localhost:${MOCK_API_PORT}`;
  const message = { title: 'Ladder week', message: 'Hold on.', audience: { kind: 'everyone' } };
  const words = { title: 'Working high up', content: { kind: 'text', text: 'Check the ladder.' } };
  const policy = { ...words, mustAccept: false, publish: true, key: randomUUID() };
  expect((await request.post(`${api}/admin/notifications`, { headers, data: message })).ok()).toBe(
    true,
  );
  expect((await request.post(`${api}/company-policies`, { headers, data: policy })).ok()).toBe(
    true,
  );
  await signInAs('modules-learner');
  const learner = new LearnerPage(page);
  await learner.open();
  await learner.main.getByRole('searchbox').fill('ladder');
  const found = (name: string) => learner.main.getByRole('region', { name, exact: true });
  await expect(found('Notifications').getByRole('link', { name: 'Ladder week' })).toBeVisible();
  await expectNoA11yViolations(page);
  await found('Policies').getByRole('button', { name: 'Working high up' }).click();
  await expect(page.getByRole('dialog', { name: 'Working high up' })).toContainText(
    'Check the ladder.',
  );
});
