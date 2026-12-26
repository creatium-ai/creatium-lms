import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { controlPeople } from '../../../helpers/people-api';
import { RADIO_SCREENS } from '../../../helpers/radio-screens';
import { expectSound } from '../../../helpers/sound';
import { expectNoSharedTaps, expectTouchTarget } from '../../../helpers/targets';

test.skip(noMockApi, 'signs in through the mock API');
test.skip(({ isMobile }) => !isMobile, 'about touch screens');

for (const { name, persona, withoutEmail, open } of RADIO_SCREENS) {
  test(`${name}: each choice is big enough for a thumb`, async ({ page, signInAs, request }) => {
    const token = await signInAs(persona);
    if (withoutEmail) {
      await controlPeople(request, token, { op: 'mail', mode: 'not_configured' });
    }
    const radios = (await open(page)).getByRole('radio');
    await expect(radios.first()).toBeVisible();
    for (const radio of await radios.all()) {
      await expectTouchTarget(radio, (await radio.textContent()) ?? name);
    }
    await expectNoSharedTaps(radios);
    await expectSound(page);
  });
}
