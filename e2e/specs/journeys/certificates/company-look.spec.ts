import { expect, test } from '../../../fixtures/learner';
import { untilStill } from '../../../helpers/a11y';
import { pickTheme } from '../../../helpers/learner-theme';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { MOCK_API_PORT } from '../../../mock-api/personas';
import { LearnerPage } from '../../../pages/learner-page';

const NAVY = { mainColor: '#0B2545', accentColor: '#EE964B' };
const SHOWN = 'rgb(11, 37, 69)';
const COURSE = `/courses/${MODULE_COURSES.grown}`;

for (const theme of ['atlas', 'paper'] as const) {
  test(`the certificate opens in the company's colors in ${theme}`, async ({
    page,
    request,
    signInAs,
  }) => {
    const token = await signInAs('it-admin');
    await pickTheme(request, token, theme);
    const saved = await request.put(`http://localhost:${MOCK_API_PORT}/admin/brand/look`, {
      headers: { authorization: `Bearer ${token}` },
      data: NAVY,
    });
    expect(saved.ok()).toBe(true);
    const learner = new LearnerPage(page);
    await signInAs('modules-learner');
    await learner.open(COURSE);
    await learner.main.getByRole('button', { name: 'Certificate' }).click();
    const dialog = page.getByRole('dialog', { name: 'Certificate' });
    await untilStill(page);
    await expect(dialog.getByRole('heading', { name: 'Certificate', exact: true })).toHaveCSS(
      'color',
      SHOWN,
    );
    await expect(dialog.getByRole('button', { name: 'Download PDF' })).toHaveCSS(
      'background-color',
      SHOWN,
    );
  });
}

test('the button stands level with the words beside it after a lesson', async ({
  page,
  context,
  signInAs,
}) => {
  const learner = new LearnerPage(page);
  await signInAs('modules-learner');
  // The last lesson that is left.
  await learner.open(`${COURSE}/items/${itemId('grown', 3)}`);
  const [tab] = await Promise.all([
    context.waitForEvent('page'),
    learner.button(/^Open the page/).click(),
  ]);
  await tab.close();
  await learner.button('I have finished').click();
  await expect(learner.link('Back to My courses')).toBeVisible();
  const button = learner.main.getByRole('button', { name: 'Certificate' });
  await expect(button).toBeVisible();
  const room = await button.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const middle = box.top + box.height / 2;
    const words = [...element.closest('[data-certificate]')!.parentElement!.children]
      .map((each) => each.getBoundingClientRect())
      .filter((each) => each.height > 0 && each.top < middle && each.bottom > middle);
    return words.map((each) => Math.abs(each.top + each.height / 2 - middle));
  });
  // Itself and at least one neighbor.
  expect(room.length).toBeGreaterThan(1);
  expect(Math.max(...room)).toBeLessThanOrEqual(1);
});
