import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';
import { takePicture } from './take-picture';

const WORKS = 'hooks.example.test';
/** The mock API takes this address for one that is down. */
const FAILS = 'down.example.test';

test.skip(noMockApi, 'signs in through the mock API');

test('pictures of the webhooks, with a message that failed', async ({ page, signInAs }) => {
  const main = page.getByRole('main');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const address = page.getByRole('textbox', { name: 'Address' });
  const last = (host: string) =>
    main.getByRole('list', { name: `Last messages: ${host}` }).getByRole('listitem');
  await signInAs('it-admin');
  await page.goto('/admin/settings/webhooks');
  await expect(main.getByText('No webhooks')).toBeVisible();
  await takePicture(page, 'webhooks-1-none');

  await button('Add webhook').click();
  await address.fill(`https://${WORKS}/lms`);
  await takePicture(page, 'webhooks-2-form');
  await button('Add').click();
  await expect(page.getByText(/^whsec_/)).toBeVisible();
  await takePicture(page, 'webhooks-3-secret-once');
  await button('Done').click();
  await button(`Send a test: ${WORKS}`).click();
  await expect(last(WORKS)).toContainText('Arrived');

  await button('Add webhook').click();
  await address.fill(`https://${FAILS}/lms`);
  await button('Add').click();
  await button('Done').click();
  await button(`Send a test: ${FAILS}`).click();
  await expect(last(FAILS)).toContainText('Did not arrive. The other system refused it (503)');
  const problem = main.getByText('The test did not arrive.');
  await expect(problem).toBeVisible();
  await takePicture(page, 'webhooks-4-test-failed', problem);
  await takePicture(page, 'webhooks-5-failed-message', last(FAILS));
});
