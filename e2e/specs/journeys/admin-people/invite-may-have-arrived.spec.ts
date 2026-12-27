import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { controlPeople } from '../../../helpers/people-api';
import { expectSound } from '../../../helpers/sound';
import { INVITE_FIXTURES } from '../../../mock-api/people-data';
import { InvitePage } from '../../../pages/invite-page';
import { PeoplePage } from '../../../pages/people-page';

const ANA = 'ana.lopes@example.org';
const TAG = 'May have arrived';
const FAILED = 'Email failed';
const HOUR = 60 * 60 * 1000;
const at = (ms: number): string => new Date(Date.now() + ms).toISOString();

test.describe('an invite the mail server did not confirm', () => {
  test('says so in the results, and asks to check before sending again', async ({
    page,
    signInAs,
    request,
  }) => {
    const invite = new InvitePage(page);
    const token = await signInAs('it-admin');
    await controlPeople(request, token, { op: 'mail', mode: 'unsure' });
    await new PeoplePage(page).openList();
    await invite.openButton.click();
    await invite.emails.fill(ANA);
    await invite.send.click();

    const row = invite.result(ANA);
    await expect(row).toContainText(TAG);
    await expect(row).toContainText('Ask them before you send it again');
    await expect(row).not.toContainText(FAILED);

    // Before the look at every size: that can outlast the minute.
    await row.getByRole('button', { name: 'Resend' }).click();
    await expect(row).toContainText('less than a minute ago');
    await expect(row).toContainText(TAG);
    await atEverySize(page, () => expectSound(page));
  });

  test('says the same in the box and on the card after sending it again', async ({
    page,
    signInAs,
    request,
  }) => {
    const invite = new InvitePage(page);
    const token = await signInAs('it-admin');
    await controlPeople(request, token, { op: 'mail', mode: 'unsure' });
    await new PeoplePage(page).openPerson(INVITE_FIXTURES.mailFailed);
    await invite.cardButton('Resend invite').click();
    await expect(invite.linkDialog).toContainText('so it may have arrived.');
    await expectSound(page);
    await invite.linkDialog.getByRole('button', { name: 'Done' }).click();
    await expect(invite.card).toContainText(TAG);
  });

  test('says so on the card and in the list only once the mail is not on its way any more', async ({
    page,
    signInAs,
    request,
  }) => {
    const people = new PeoplePage(page);
    const { card } = new InvitePage(page);
    const token = await signInAs('it-admin');
    const id = INVITE_FIXTURES.mailFailed;
    const madeAt = (sentAt: string) => {
      const noAnswer = { mail: 'failed', unsure: true } as const;
      const invite = { sentAt, expiresAt: at(24 * HOUR), sendCount: 1, ...noAnswer };
      return controlPeople(request, token, { op: 'edit', id, patch: { invite } });
    };

    await madeAt(at(0));
    await people.openPerson(id);
    await expect(card).toContainText('just now');
    await expect(card).not.toContainText(TAG);
    await expect(card).not.toContainText(FAILED);

    await madeAt(at(-HOUR));
    await people.openPerson(id);
    await expect(card).toContainText(TAG);
    await expect(card).toContainText('Ask them first.');
    await atEverySize(page, () => expectSound(page));
    await people.openList('?status=invited');
    await expect(people.results).toContainText(TAG);
  });
});
