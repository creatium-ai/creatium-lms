import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectInSight } from '../../../helpers/in-sight';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { controlPeople, peopleRequests } from '../../../helpers/people-api';
import { expectTouchTarget } from '../../../helpers/targets';
import { LONG_UNIT_NAME, UNITS } from '../../../mock-api/org-tree-data';
import { FIXTURES } from '../../../mock-api/people-data';
import { BROKEN_REQUEST_ID, PEOPLE } from '../../../mock-api/personas';
import { OrgTreePage } from '../../../pages/org-tree-page';
import { PeoplePage } from '../../../pages/people-page';

const HTTP_OK = 200;
const NARROWEST = { width: 320, height: 640 };
const SMALL_PHONE = { width: 360, height: 800 };
// The mock API puts this in every error message; the page must never show an API's words.
const RAW_API_TEXT = 'must never reach the page';
const READ_ONLY = 'You can see people, but not change them.';
const STALE =
  'Someone else changed this person while you had the page open. You now see them as they are.';
const BY_HAND = 'manual';

async function expectSound(people: PeoplePage, page: Page): Promise<void> {
  await expectNoA11yViolations(page);
  await expectNoHorizontalOverflow(page);
  await expect(people.main.getByText(RAW_API_TEXT)).toHaveCount(0);
}

test.describe('one person', () => {
  test('an IT admin opens a person from the list and renames them', async ({
    page,
    signInAs,
    isMobile,
  }) => {
    const people = new PeoplePage(page);
    await signInAs('it-admin');
    await people.openList('?q=mbeki');
    if (isMobile) {
      await expectTouchTarget(people.button('Clear search'), 'clear search');
    }

    await test.step('the name in the list leads to their own page', async () => {
      await people.person('Grace Mbeki').click();
      await expect(page).toHaveURL(new RegExp(`/admin/people/${FIXTURES.plain}$`));
      await expect(people.heading('Grace Mbeki')).toBeVisible();
      await expect(people.section('Status').getByText('Active. Can sign in.')).toBeVisible();
      await expect(people.section('Groups').getByRole('listitem')).toHaveText([
        /Book club.*Added by hand/,
        /Engineering.*From the sync/,
      ]);
      await expectSound(people, page);
    });

    await test.step('every control is big enough for a thumb', async () => {
      if (!isMobile) {
        return;
      }
      await expectTouchTarget(people.button('Edit details'), 'edit');
      await expectTouchTarget(people.button('Deactivate'), 'deactivate');
      await expectTouchTarget(people.link('People'), 'back to the list');
      await expectTouchTarget(people.button('Change roles'), 'change roles');
      await people.openRoles();
      await expectTouchTarget(people.role('Creator'), 'a role switch');
      await people.closeRoles();
    });

    await test.step('an email is fixed once the person has signed in, with the reason', async () => {
      await people.button('Edit details').click();
      await expect(people.field('Email')).toHaveAttribute('readonly', '');
      await expect(people.main.getByText(/Fixed after the first sign-in/)).toBeVisible();
      await expectSound(people, page);
    });

    await test.step('an empty name is refused before anything is sent', async () => {
      await people.field('Name').fill('');
      await people.button('Save').click();
      await expect(people.main.getByText('Enter a name of up to 200 characters.')).toBeVisible();
      await expectSound(people, page);
    });

    await test.step('a new name is saved and shown everywhere', async () => {
      await people.field('Name').fill('Grace Mbeki-Ndlovu');
      await people.button('Save').click();
      await expect(people.heading('Grace Mbeki-Ndlovu')).toBeVisible();
      await expect(people.main.getByRole('status').getByText('Saved.')).toBeVisible();
      await expect(people.button('Edit details')).toBeFocused();
    });

    await test.step('the list shows the new name without a reload', async () => {
      await people.link('People').click();
      await people.search.fill('ndlovu');
      await expect(people.person('Grace Mbeki-Ndlovu')).toBeVisible();
    });
  });

  test('the teams a person is in are read on their page, and lead to each team', async ({
    page,
    signInAs,
  }) => {
    const people = new PeoplePage(page);
    const teams = people.section('Teams');
    await signInAs('admin');

    await test.step('no team is said in words', async () => {
      await people.openPerson(FIXTURES.plain);
      await expect(teams.getByText('No team')).toBeVisible();
    });

    await test.step('a very long name wraps on a small phone', async () => {
      await page.setViewportSize(NARROWEST);
      await people.openPerson(FIXTURES.longName);
      await expect(teams.getByRole('link')).toHaveText([LONG_UNIT_NAME, 'Enterprise']);
      await expectSound(people, page);
      await page.setViewportSize(SMALL_PHONE);
      await expectNoHorizontalOverflow(page);
    });

    await test.step('the first three are named, and the rest are counted', async () => {
      await people.openPerson(FIXTURES.twoSources);
      await expect(teams.getByRole('listitem')).toHaveText(['Facilities', 'Finance', 'Sales']);
      await expect(teams.getByText('and 2 more')).toBeVisible();
    });

    await test.step('a team opens from its name', async () => {
      await teams.getByRole('link', { name: 'Finance' }).click();
      await expect(page).toHaveURL(new RegExp(`/admin/organisation\\?unit=${UNITS.finance}$`));
      await expect(new OrgTreePage(page).card('Finance')).toBeVisible();
    });
  });

  test('the email of someone who never signed in can be changed, unless it is taken', async ({
    page,
    signInAs,
  }) => {
    const people = new PeoplePage(page);
    await signInAs('it-admin');
    await people.openPerson(FIXTURES.invited);
    await expect(people.section('Status').getByText('Added. Has not signed in yet.')).toBeVisible();
    await people.button('Edit details').click();

    await test.step('an email another person uses is refused on the field', async () => {
      await people.field('Email').fill('grace.mbeki@example.org');
      await people.button('Save').click();
      await expect(people.main.getByText('Another person already uses this email.')).toBeVisible();
      await expect(people.field('Email')).toHaveAttribute('aria-invalid', 'true');
      await expect(people.field('Email')).toHaveValue('grace.mbeki@example.org');
      await expectSound(people, page);
    });

    await test.step('a free one is saved', async () => {
      await people.field('Email').fill('Ben.Carter@Example.com');
      await people.button('Save').click();
      await expect(people.main.getByText('ben.carter@example.com')).toBeVisible();
    });
  });

  test('deactivate and reactivate each ask first and say what they mean', async ({
    page,
    signInAs,
    isMobile,
  }) => {
    const people = new PeoplePage(page);
    await signInAs('it-admin');
    await people.openPerson(FIXTURES.plain);

    await test.step('turning the account off has a box that says what it does', async () => {
      const box = people.section('Turn off this account');
      await expect(box.getByText('Their progress is kept.', { exact: false })).toBeVisible();
      await expect(box.getByRole('button', { name: 'Deactivate' })).toBeVisible();
      await expect(
        people.section('Status').getByRole('button', { name: 'Deactivate' }),
      ).toHaveCount(0);
    });

    await test.step('the question says what deactivating means', async () => {
      await people.button('Deactivate').click();
      await expect(people.dialog.getByText('Deactivate Grace Mbeki?')).toBeVisible();
      await expect(people.dialog.getByText(/will not be able to sign in/)).toBeVisible();
      await expectSound(people, page);
      if (isMobile) {
        await expectTouchTarget(people.dialogButton('Cancel'), 'cancel');
        await expectTouchTarget(people.dialogButton('Deactivate'), 'confirm');
      }
    });

    await test.step('Escape changes nothing and returns to the button', async () => {
      await page.keyboard.press('Escape');
      await expect(people.dialog).toHaveCount(0);
      await expect(people.button('Deactivate')).toBeFocused();
      await expect(people.section('Status').getByText('Active. Can sign in.')).toBeVisible();
    });

    await test.step('confirming deactivates, and the same button now reactivates', async () => {
      await people.button('Deactivate').click();
      await people.dialogButton('Deactivate').click();
      await expect(
        people.main.getByText('Grace Mbeki is deactivated and cannot sign in.'),
      ).toBeVisible();
      await expect(people.section('Status').getByText(/Cannot sign in/)).toBeVisible();
      await expect(
        people.section('Turn this account on again').getByRole('button', { name: 'Reactivate' }),
      ).toBeVisible();
      await expectSound(people, page);
    });

    await test.step('reactivating asks too, then lets them sign in again', async () => {
      await people.button('Reactivate').click();
      await expect(people.dialog.getByText(/sign in again, with the roles they had/)).toBeVisible();
      await expectSound(people, page);
      await people.dialogButton('Reactivate').click();
      await expect(people.main.getByText('Grace Mbeki can sign in again.')).toBeVisible();
      await expect(people.button('Deactivate')).toBeVisible();
    });
  });

  test('giving a role asks first, and so does taking it away', async ({ page, signInAs }) => {
    const people = new PeoplePage(page);
    await signInAs('it-admin');
    await people.openPerson(FIXTURES.plain);

    await test.step('each role says in one line what it allows', async () => {
      await people.openRoles();
      const roles = people.rolesDialog;
      await expect(roles.getByText('Can do everything in the admin area.')).toBeVisible();
      await expect(roles.getByText('Can manage courses.')).toBeVisible();
    });

    await test.step('the question names the person, the role and what it allows', async () => {
      await people.role('Manager').click();
      await expect(people.dialog.getByText('Give Grace Mbeki the Manager role?')).toBeVisible();
      await expect(people.dialog.getByText('Can see people and their progress.')).toBeVisible();
      await expectSound(people, page);
    });

    await test.step('Cancel gives nothing', async () => {
      await people.dialogButton('Cancel').click();
      await expect(people.dialog).toHaveCount(0);
      await expect(people.role('Manager')).toHaveAttribute('aria-checked', 'false');
    });

    await test.step('the keyboard alone can give it', async () => {
      await people.role('Manager').focus();
      await page.keyboard.press('Space');
      await expect(people.dialogButton('Give role')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(
        people.rolesDialog.getByText('Grace Mbeki now has the Manager role.'),
      ).toBeVisible();
      await expect(people.role('Manager')).toHaveAttribute('aria-checked', 'true');
      await expectSound(people, page);
    });

    await test.step('one tap takes nothing away: the question says what they lose', async () => {
      await people.role('Manager').click();
      await expect(
        people.dialog.getByText('Take the Manager role from Grace Mbeki?'),
      ).toBeVisible();
      await expect(people.dialog.getByText(/You can give the role back\./)).toBeVisible();
      await expectSound(people, page);
      await people.dialogButton('Cancel').click();
      await expect(people.dialog).toHaveCount(0);
      await expect(people.role('Manager')).toHaveAttribute('aria-checked', 'true');
    });

    await test.step('after a yes it is gone', async () => {
      await people.role('Manager').click();
      await people.dialogButton('Remove role').click();
      await expect(
        people.rolesDialog.getByText('Grace Mbeki no longer has the Manager role.'),
      ).toBeVisible();
      await expect(people.role('Manager')).toHaveAttribute('aria-checked', 'false');
    });
  });

  test('a role another source also gives stays after removing it here, and the page says so', async ({
    page,
    signInAs,
  }) => {
    const people = new PeoplePage(page);
    await signInAs('it-admin');
    await people.openPerson(FIXTURES.twoSources);
    await people.openRoles();
    await expect(
      people.rolesDialog.getByText(/Also given by your directory sync. Removing it here will not/),
    ).toBeVisible();
    await people.role('Creator').click();
    await expect(people.dialog.getByText(/Removing it here will not take it away/)).toBeVisible();
    await people.dialogButton('Remove role').click();
    await expect(
      people.rolesDialog.getByText(
        'Removed here, but Farid Haddad still has the Creator role from your directory sync.',
      ),
    ).toBeVisible();
    await expect(people.role('Creator')).toHaveAttribute('aria-checked', 'true');
    await expect(people.role('Creator')).toBeDisabled();
    await expectSound(people, page);
  });
});

test.describe('what the API refuses, in plain words next to the action', () => {
  test('deactivating yourself is not offered, and the page says why', async ({
    page,
    signInAs,
  }) => {
    const people = new PeoplePage(page);
    await signInAs('it-admin');
    await people.openPerson(PEOPLE['it-admin'].id);
    await expect(people.button('Deactivate')).toBeDisabled();
    await expect(
      people.section('Turn off this account').getByText('You cannot deactivate your own account.'),
    ).toBeVisible();
    await expectSound(people, page);
  });

  test('your own last role that manages roles is not offered for removal, with the reason', async ({
    page,
    signInAs,
  }) => {
    const people = new PeoplePage(page);
    await signInAs('admin');
    await people.openPerson(PEOPLE.admin.id);
    await people.openRoles();
    await expect(people.role('Admin')).toBeDisabled();
    await expect(people.role('Admin')).toHaveAttribute('aria-checked', 'true');
    await expect(
      people.rolesDialog.getByText(
        'This is your last role that lets you manage roles, so you cannot remove it. Ask another admin.',
      ),
    ).toBeVisible();
    await expectSound(people, page);
  });

  test('a deactivated person is offered no new role, with the reason', async ({
    page,
    signInAs,
  }) => {
    const people = new PeoplePage(page);
    await signInAs('it-admin');
    await people.openPerson(FIXTURES.deactivated);
    await people.openRoles();
    await expect(people.role('Creator')).toBeDisabled();
    await expect(
      people.rolesDialog
        .getByText('This person is deactivated, so they cannot be given this role.')
        .first(),
    ).toBeVisible();
    await expectSound(people, page);
  });

  test('an admin cannot take away their own Admin role', async ({ page, signInAs }) => {
    const people = new PeoplePage(page);
    await signInAs('it-admin');
    await people.openPerson(PEOPLE['it-admin'].id);
    await people.openRoles();
    await expect(people.role('Admin')).toHaveAttribute('aria-checked', 'true');
    await expect(people.role('Admin')).toBeDisabled();
    await expect(
      people.rolesDialog.getByText(/This is your last role that lets you manage roles/),
    ).toBeVisible();
    await expectSound(people, page);
  });

  test('a person changed behind the page: the answer says so and shows them as they are', async ({
    page,
    signInAs,
    request,
  }) => {
    const people = new PeoplePage(page);
    const token = await signInAs('admin');
    await people.openPerson(FIXTURES.plain);
    await expect(people.button('Deactivate')).toBeVisible();

    // Another admin makes this person an admin while the page is open.
    await controlPeople(request, token, {
      op: 'edit',
      id: FIXTURES.plain,
      patch: { roles: [{ role: 'it_admin', sources: [BY_HAND] }] },
    });
    await people.button('Deactivate').click();
    await people.dialogButton('Deactivate').click();

    await expect(people.main.getByText(STALE)).toBeVisible();
    await people.openRoles();
    await expect(people.role('Admin')).toHaveAttribute('aria-checked', 'true');
    await expectSound(people, page);
  });

  test('a role refusal stays next to the role once the page shows the viewer as they now are', async ({
    page,
    signInAs,
    request,
  }) => {
    const people = new PeoplePage(page);
    const token = await signInAs('admin');
    await people.openPerson(FIXTURES.twoSources);
    await people.openRoles();
    // Another admin takes the viewer's admin role away while the page is open.
    await controlPeople(request, token, {
      op: 'edit',
      id: PEOPLE.admin.id,
      patch: { roles: [{ role: 'manager', sources: [BY_HAND] }] },
    });
    await people.role('Creator').click();
    await people.dialogButton('Remove role').click();
    await expect(people.section('Roles').getByRole('alert')).toHaveText(
      'You no longer have permission to do this. Your access changed while this page was open.',
    );
    await expect(people.main.getByText(READ_ONLY)).toBeVisible();
    await expect(page.getByRole('switch')).toHaveCount(0);
    await expectSound(people, page);
  });

  test('a person removed behind the page: the page says they no longer exist', async ({
    page,
    signInAs,
    request,
  }) => {
    const people = new PeoplePage(page);
    const token = await signInAs('it-admin');
    await people.openPerson(FIXTURES.plain);
    await controlPeople(request, token, { op: 'remove', id: FIXTURES.plain });
    await people.openRoles();
    await people.role('Creator').click();
    await people.dialogButton('Give role').click();
    await expect(people.heading('This person no longer exists')).toBeVisible();
    await expectSound(people, page);
    await people.link('Back to people').click();
    await expect(people.heading('People')).toBeVisible();
  });

  for (const id of ['99999999-9999-4999-8999-999999999999', 'not-an-id']) {
    test(`an address with nobody behind it (${id}) says so`, async ({ page, signInAs }) => {
      const people = new PeoplePage(page);
      await signInAs('it-admin');
      const response = await people.openPerson(id);
      expect(response?.status()).toBe(HTTP_OK);
      await expect(people.heading('This person does not exist')).toBeVisible();
      await expect(people.link('Back to people')).toBeVisible();
      await expectSound(people, page);
    });
  }

  test('when the API fails during a change, the page says what is and is not known', async ({
    page,
    signInAs,
    request,
  }) => {
    const people = new PeoplePage(page);
    const token = await signInAs('it-admin');
    await people.openPerson(FIXTURES.twoSources);
    await people.openRoles();
    const roles = people.rolesDialog;

    await test.step('no answer: it may or may not be saved, with a reload', async () => {
      await controlPeople(request, token, { op: 'fail', mode: 'down' });
      await people.role('Creator').click();
      await people.dialogButton('Remove role').click();
      await expect(roles.getByRole('alert')).toContainText('may or may not have been saved');
      await expectSound(people, page);
      await controlPeople(request, token, { op: 'fail', mode: null });
      const reads = async () =>
        (await peopleRequests(request, token)).filter((line) => line.startsWith('GET /people/'))
          .length;
      const before = await reads();
      await roles.getByRole('button', { name: 'Reload' }).click();
      await expect(roles.getByRole('alert')).toHaveCount(0);
      // The reload reads the person again; breaking the API before that would break the page.
      await expect.poll(reads).toBeGreaterThan(before);
    });

    await test.step('an unexpected answer: not saved, with a reference', async () => {
      await controlPeople(request, token, { op: 'fail', mode: 'broken' });
      await people.role('Creator').click();
      await people.dialogButton('Remove role').click();
      await expect(roles.getByRole('alert')).toContainText(`Reference: ${BROKEN_REQUEST_ID}`);
      await expectSound(people, page);
    });

    await test.step('access to people taken away meanwhile: the page says so', async () => {
      await controlPeople(request, token, { op: 'fail', mode: 'forbidden' });
      await people.role('Creator').click();
      await people.dialogButton('Remove role').click();
      await expect(people.main.getByText('You can no longer see people')).toBeVisible();
      await expect(page).toHaveTitle('People · Your LMS admin');
      await expectSound(people, page);
    });
  });

  test('the reason a change at the foot of the page got no answer is in sight', async ({
    page,
    signInAs,
    request,
  }) => {
    const people = new PeoplePage(page);
    const token = await signInAs('it-admin');
    await people.openPerson(FIXTURES.plain);
    await controlPeople(request, token, { op: 'fail', mode: 'down' });
    await people.main.getByRole('button', { name: 'Deactivate', exact: true }).click();
    const question = page.getByRole('alertdialog');
    await question.getByRole('button', { name: 'Deactivate' }).click();
    await expect(question).toHaveCount(0);
    await expectInSight(page, people.main.getByRole('alert'));
    await controlPeople(request, token, { op: 'fail', mode: null });
  });

  test('a person page that cannot be loaded says why and recovers', async ({
    page,
    signInAs,
    request,
  }) => {
    const people = new PeoplePage(page);
    const token = await signInAs('it-admin');
    await controlPeople(request, token, { op: 'fail', mode: 'down' });
    const response = await people.openPerson(FIXTURES.plain);
    expect(response?.status()).toBe(HTTP_OK);
    await expect(people.main.getByText('We could not reach the server')).toBeVisible();
    await expectSound(people, page);
    await controlPeople(request, token, { op: 'fail', mode: null });
    await people.button('Try again').click();
    await expect(people.heading('Grace Mbeki')).toBeVisible();
  });
});

test.describe('people who may only look', () => {
  test('a manager sees a person, read-only, and the page does not look broken', async ({
    page,
    signInAs,
  }) => {
    const people = new PeoplePage(page);
    await signInAs('manager');
    await people.openList('?q=haddad');
    await people.person('Farid Haddad').click();
    await expect(people.heading('Farid Haddad')).toBeVisible();
    await expect(people.main.getByText(READ_ONLY)).toBeVisible();
    await expect(people.main.getByRole('button')).toHaveCount(0);
    await expect(people.main.getByRole('switch')).toHaveCount(0);
    const roles = people.section('Roles');
    await expect(roles.getByText('Creator')).toBeVisible();
    await expect(roles.getByText('Can manage courses.')).toBeVisible();
    await expectSound(people, page);
  });

  test('a role this version does not know is listed as text', async ({ page, signInAs }) => {
    const people = new PeoplePage(page);
    await signInAs('manager');
    await people.openPerson(PEOPLE['newer-api'].id);
    await expect(people.heading(PEOPLE['newer-api'].email)).toBeVisible();
    const roles = people.section('Roles');
    await expect(roles.getByText('librarian')).toBeVisible();
    await expect(
      roles.getByText('This version of the admin area does not know this role.'),
    ).toBeVisible();
    await expectSound(people, page);
  });

  test('a person with no admin access sees no person', async ({ page, signInAs }) => {
    await signInAs('learner');
    const response = await page.goto(`/admin/people/${FIXTURES.plain}`);
    expect(response?.status()).toBe(HTTP_OK);
    await expect(
      page.getByRole('heading', { level: 1, name: 'You do not have admin access' }),
    ).toBeVisible();
    await expect(page.getByText('Grace Mbeki')).toHaveCount(0);
    await expectNoA11yViolations(page);
  });
});

test('the longest name and email fit the narrowest phone', async ({ page, signInAs }) => {
  const people = new PeoplePage(page);
  await signInAs('it-admin');
  await people.openPerson(FIXTURES.longName);
  await expect(people.section('Status')).toBeVisible();
  await expectSound(people, page);
  await page.setViewportSize(NARROWEST);
  await expectNoHorizontalOverflow(page);
});

test('an email too long for one line beside "Edit details" goes on after its @', async ({
  page,
  signInAs,
}) => {
  const people = new PeoplePage(page);
  await signInAs('it-admin');
  await page.setViewportSize(SMALL_PHONE);
  await people.openPerson(FIXTURES.plain);
  await expect(people.button('Edit details')).toBeVisible();
  const email = page.getByRole('main').getByText('grace.mbeki@example.org', { exact: true });
  const lines = await email.evaluate((element) =>
    [...element.childNodes]
      .filter(({ nodeType }) => nodeType === Node.TEXT_NODE)
      .map((part) => {
        const range = document.createRange();
        range.selectNodeContents(part);
        return range.getClientRects().length;
      }),
  );
  expect(lines, 'lines of the name and of the domain').toEqual([1, 1]);
  await expectNoHorizontalOverflow(page);
});

test('the longest name and email fit the list, at any width', async ({ page, signInAs }) => {
  const people = new PeoplePage(page);
  await signInAs('it-admin');
  await people.openList('?q=wolfe');
  await expect(people.people).toHaveCount(1);
  await expectSound(people, page);
  await page.setViewportSize(NARROWEST);
  await expect(people.people).toHaveCount(1);
  await expectNoHorizontalOverflow(page);
});
