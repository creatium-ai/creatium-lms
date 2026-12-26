import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { loseAnswers } from '../../../helpers/lose-answers';
import { controlPeople } from '../../../helpers/people-api';

const PATH = '/admin/settings/email';

test('an admin turns on emails about new courses, and off again', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  await page.goto(PATH);
  const main = page.getByRole('main');
  const toggle = main.getByRole('switch', { name: 'Course emails' });
  await expect(toggle).not.toBeChecked();
  const press = async () => {
    const answer = page.waitForResponse((response) => response.request().method() === 'POST');
    await toggle.click();
    await (await answer).finished();
  };
  await press();
  await expect(toggle).toBeChecked();
  await page.reload();
  await expect(toggle).toBeChecked();
  await atEverySize(page, async () => {
    await expect(toggle).toBeVisible();
  });
  await press();
  await page.reload();
  await expect(toggle).not.toBeChecked();
});

test('a change whose answer was lost is shown as it was saved', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  await page.goto(PATH);
  const toggle = page.getByRole('main').getByRole('switch', { name: 'Course emails' });
  await expect(toggle).not.toBeChecked();
  let isLost = false;
  await page.route(`**${PATH}`, async (route) => {
    if (route.request().method() !== 'POST' || isLost) {
      return route.continue();
    }
    isLost = true;
    await route.fetch();
    return route.fulfill({ contentType: 'text/html', body: '' });
  });

  // The first answer is the lost one, the second is the setting read again. A reload before that
  // one has come would cut it off.
  let posts = 0;
  const readAgain = page.waitForResponse(
    (response) => response.request().method() === 'POST' && ++posts === 2,
  );
  await toggle.click();
  await (await readAgain).finished();
  await expect(toggle).toBeChecked();
  await expect(toggle).toBeEnabled();
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
  await page.unroute(`**${PATH}`);
  await page.reload();
  await expect(toggle).toBeChecked();
  await toggle.click();
});

test('Back and Forward show what is saved, also when nothing at all was answered', async ({
  page,
  signInAs,
}) => {
  await signInAs('it-admin');
  await page.goto('/admin/settings');
  const main = page.getByRole('main');
  await main.getByRole('link', { name: 'Email' }).click();
  const toggle = main.getByRole('switch', { name: 'Course emails' });
  await expect(toggle).not.toBeChecked();
  // The change arrives and is saved. Neither it nor the reading after it is answered.
  const answerAgain = await loseAnswers(page, PATH);
  await toggle.click();
  await expect(main.getByRole('alert')).toContainText('is not known');
  await answerAgain();

  await page.goBack();
  await expect(page).toHaveURL('/admin/settings');
  await expect(main.getByRole('link', { name: 'Email' })).toBeVisible();
  await page.goForward();
  await expect(toggle).toBeChecked();
});

for (const isAnswered of [true, false]) {
  const answer = isAnswered ? 'is answered' : 'is never answered';
  test(`Forward shows what is saved when the page was left before the change ${answer}`, async ({
    page,
    signInAs,
  }) => {
    await signInAs('it-admin');
    await page.goto('/admin/settings');
    const main = page.getByRole('main');
    await main.getByRole('link', { name: 'Email' }).click();
    const toggle = main.getByRole('switch', { name: 'Course emails' });
    await expect(toggle).not.toBeChecked();
    // The change is saved, and its answer is held until the person is on the page before.
    let letGo = (): void => undefined;
    const hasLeft = new Promise<void>((resolve) => (letGo = resolve));
    let arrived = (): void => undefined;
    const isSaved = new Promise<void>((resolve) => (arrived = resolve));
    await page.route('**/admin/settings**', async (route) => {
      if (route.request().method() !== 'POST') {
        return route.fallback();
      }
      const response = await route.fetch();
      arrived();
      await hasLeft;
      return route.fulfill(isAnswered ? { response } : { contentType: 'text/html', body: '' });
    });
    await toggle.click();
    await isSaved;
    await page.goBack();
    await expect(page).toHaveURL('/admin/settings');
    await expect(main.getByRole('link', { name: 'Email' })).toBeVisible();

    const drawnAnew = page.waitForResponse(
      (response) => response.request().method() === 'GET' && 'rsc' in response.request().headers(),
    );
    letGo();
    await (await drawnAnew).finished();
    await page.goForward();
    await expect(toggle).toBeChecked();
  });
}

test('an LMS without email says so, and has no switch', async ({ page, signInAs, request }) => {
  const token = await signInAs('it-admin');
  await controlPeople(request, token, { op: 'mail', mode: 'not_configured' });
  await page.goto(PATH);
  const main = page.getByRole('main');
  await atEverySize(page, async () => {
    await expect(main).toContainText('This LMS cannot send email yet');
    await expect(main.getByRole('switch')).toHaveCount(0);
  });
});

test('where companies share a mail server, the page has only this switch', async ({
  page,
  signInAs,
}) => {
  await signInAs('two-lms');
  await page.goto('/admin/settings');
  const main = page.getByRole('main');
  await main.getByRole('link', { name: 'Email' }).click();
  await expect(page).toHaveURL(PATH);
  await atEverySize(page, async () => {
    await expect(main.getByRole('switch', { name: 'Course emails' })).toBeVisible();
    await expect(main.getByRole('radio')).toHaveCount(0);
    await expect(main.getByRole('textbox')).toHaveCount(0);
  });
});
