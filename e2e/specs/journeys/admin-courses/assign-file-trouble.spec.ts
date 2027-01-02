import { expect, test } from '../../../fixtures/learner';
import { assignElsewhere, coursesNamed, endAccessElsewhere } from '../../../helpers/courses-api';
import { expectSound } from '../../../helpers/sound';
import { GROUP_FIXTURES } from '../../../mock-api/groups-data';
import { FIXTURES } from '../../../mock-api/people-data';
import { AssignFilePage } from '../../../pages/assign-file-page';

const YEAR = new Date().getUTCFullYear() + 1;
const BOOK_CLUB = { kind: 'group', groupId: GROUP_FIXTURES.byHand } as const;

test('a quote that is never closed is named by its line, and the next file is read', async ({
  pageExpecting,
  signInAs,
}) => {
  const page = await pageExpecting([/^HTTP 400: \S+\/assign\/check$/, /status of 400/]);
  const file = new AssignFilePage(page);
  await signInAs('admin');
  await file.open();
  await file.choose([
    'grace.mbeki@example.org,Data privacy,,',
    'ben.carter@example.org,"Data privacy,,',
  ]);
  await expect(file.main.getByRole('alert')).toContainText(
    'A quote that opens on line 3 is never closed.',
  );
  await expectSound(page);

  await file.choose(['ben.carter@example.org,"Data privacy",,']);
  await expect(file.button('Save 1 assignment')).toBeVisible();
});

test('a due date after the access they have already names that day', async ({
  page,
  signInAs,
  request,
}) => {
  const file = new AssignFilePage(page);
  const token = await signInAs('admin');
  const [{ id: course } = { id: '' }] = await coursesNamed(request, token, 'Data privacy');
  await assignElsewhere(request, token, { course, target: BOOK_CLUB, due: { kind: 'none' } });
  const endsAt = `${YEAR}-03-01T23:59:59.000Z`;
  await endAccessElsewhere(request, token, { course, person: FIXTURES.plain, endsAt });

  await file.open();
  await file.choose([`grace.mbeki@example.org,Data privacy,${YEAR}-06-01,${YEAR}-12-31`]);
  const line = file.lines("Lines that can't be used (1)");
  await expect(line).toContainText(`Their access already ends on 1 Mar ${YEAR}`);
  await expect(line).toContainText(`In your file: due date “${YEAR}-06-01”`);
  // The end in the file is not the one that is in the way.
  await expect(line).not.toContainText(`${YEAR}-12-31`);
  await expectSound(page);
});
