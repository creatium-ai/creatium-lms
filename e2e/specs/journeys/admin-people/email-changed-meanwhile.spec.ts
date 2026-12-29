import { expect, test } from '../../../fixtures/test';
import { expectClearOfTabs } from '../../../helpers/clear-of-tabs';
import { atEverySize } from '../../../helpers/every-size';
import { controlPeople } from '../../../helpers/people-api';
import { FIXTURES } from '../../../mock-api/people-data';
import { PeoplePage } from '../../../pages/people-page';

const THEIRS = 'ben.carter@new.example.org';
const MINE = 'b.carter@example.org';

test('an email someone else changed meanwhile is told, and replaced on purpose', async ({
  page,
  request,
  signInAs,
  isMobile,
}) => {
  test.slow();
  const people = new PeoplePage(page);
  const token = await signInAs('it-admin');
  await people.openPerson(FIXTURES.invited);
  await people.button('Edit details').click();
  const patch = { email: THEIRS };
  await controlPeople(request, token, { op: 'edit', id: FIXTURES.invited, patch });

  await people.field('Email').fill(MINE);
  await people.button('Save').click();

  const alert = people.main.getByRole('alert');
  await expect(alert).toContainText('Someone else changed this person meanwhile');
  await expect(alert).toContainText(`Email is now “${THEIRS}”.`);
  await expect(people.field('Email')).toHaveValue(MINE);
  await expectClearOfTabs(alert);
  if (!isMobile) {
    await atEverySize(page, () => expect(alert).toBeVisible());
  }

  await people.button('Save').click();
  await expect(people.main.getByText('Saved.')).toBeVisible();
  await expect(people.main.getByText(MINE)).toBeVisible();
});
