import type { Locator } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { controlPeople } from '../../../helpers/people-api';
import { expectDrawnTouchSize, expectTouchTarget } from '../../../helpers/targets';
import { GROUP_FIXTURES } from '../../../mock-api/groups-data';
import { INVITE_FIXTURES } from '../../../mock-api/people-data';
import { GroupsPage } from '../../../pages/groups-page';
import { InvitePage } from '../../../pages/invite-page';
import { PeoplePage } from '../../../pages/people-page';

const SMALL_PHONE = { width: 360, height: 800 };
const COPY_LINK = { name: 'Copy link', exact: true };

async function expectAllDrawnForTouch(controls: Record<string, Locator>): Promise<void> {
  for (const [name, control] of Object.entries(controls)) {
    await expect(control, name).toBeVisible();
    await expectDrawnTouchSize(control, name);
  }
}

test.describe('the people screens on a small phone: buttons as tall as a finger needs', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize(SMALL_PHONE);
  });

  test('the list: the two halves of the section and the paging', async ({ page, signInAs }) => {
    const people = new PeoplePage(page);
    const groups = new GroupsPage(page);
    await signInAs('it-admin');
    await people.openList();
    await expectAllDrawnForTouch({
      'People tab': groups.tab('People'),
      'Groups tab': groups.tab('Groups'),
      Previous: people.pageButton('Previous'),
      Next: people.pageButton('Next'),
    });
  });

  test('a person’s page: editing, the invite and the account', async ({ page, signInAs }) => {
    const people = new PeoplePage(page);
    await signInAs('it-admin');
    await people.openPerson(INVITE_FIXTURES.sent);
    await expectAllDrawnForTouch({
      'Edit details': people.button('Edit details'),
      'Resend invite': people.button('Resend invite'),
      'Cancel invite': people.button('Cancel invite'),
      'Change roles': people.button('Change roles'),
      Deactivate: people.button('Deactivate'),
    });
    await people.button('Edit details').click();
    await expectAllDrawnForTouch({
      Save: people.button('Save'),
      Cancel: people.button('Cancel'),
    });
  });

  test('an invite link: the button that copies it, after sending and in the results', async ({
    page,
    signInAs,
    request,
  }) => {
    const people = new PeoplePage(page);
    const invite = new InvitePage(page);
    const token = await signInAs('it-admin');
    await controlPeople(request, token, { op: 'mail', mode: 'not_configured' });
    await people.openPerson(INVITE_FIXTURES.linkOnly);
    await people.button('Resend invite').click();
    await expectAllDrawnForTouch({
      'Copy link, sent again': invite.linkDialog.getByRole('button', COPY_LINK),
    });
    await invite.linkDialog.getByRole('button', { name: 'Done', exact: true }).click();

    await people.openList();
    await invite.openButton.click();
    await invite.emails.fill('new.starter@example.org');
    await invite.send.click();
    await expectAllDrawnForTouch({
      'Copy link, results': invite.results.getByRole('button', COPY_LINK),
    });
  });

  test('a group’s page: editing, adding, removing, paging and deleting', async ({
    page,
    signInAs,
    isMobile,
  }) => {
    const groups = new GroupsPage(page);
    await signInAs('it-admin');
    await groups.openGroup(GROUP_FIXTURES.large);
    await expectAllDrawnForTouch({
      'Edit group': groups.button('Edit group'),
      'Add people': groups.button('Add people'),
      'Previous page': groups.button('Previous page'),
      'Next page': groups.button('Next page'),
      'Delete group': groups.button('Delete group'),
    });
    if (isMobile) {
      const options = groups.memberResults.getByRole('button', { name: /^Options for / }).first();
      await expectTouchTarget(options, 'options for a member');
      await options.click();
      await expectTouchTarget(page.getByRole('menuitem', { name: 'Remove from group' }), 'remove');
      await page.keyboard.press('Escape');
    }
    await groups.button('Edit group').click();
    await expectAllDrawnForTouch({
      Save: groups.button('Save'),
      Cancel: groups.button('Cancel'),
    });
    await groups.openAdd();
    await expectAllDrawnForTouch({ 'Add to group': groups.addButton });
  });
});
