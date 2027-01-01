import { expect, test } from '../../../fixtures/learner';
import { atEverySize } from '../../../helpers/every-size';
import { expectSound } from '../../../helpers/sound';
import { EnrolmentListPage, LIST_PATH } from '../../../pages/enrolment-list-page';

// Grace has "Handling price objections" by hand already, and Ben does not have "Data privacy".
const FIRST = [
  'ben.carter@example.org,Data privacy,add',
  'grace.mbeki@example.org,Handling price objections,remove',
  'nobody@example.org,Data privacy,add',
];
const SECOND = ['ben.carter@example.org,Data privacy,remove'];

test('a list gives a course and takes it away again, and keeps what was given by hand', async ({
  page,
  signInAs,
}) => {
  const list = new EnrolmentListPage(page);
  await signInAs('admin');

  await test.step('the check says what will change, and saves nothing', async () => {
    await list.openFromAssign();
    await expectSound(page);
    await list.choose(FIRST);
    await expect(list.counts).toHaveText([
      ...['1 to assign', '0 to take away', '1 stay as they are', "1 can't be used"],
    ]);
    await expect(list.lines('To assign (1)')).toHaveText([/Line 2.*Ben Carter.*Data privacy/]);
    await expect(list.lines('Given by hand, so they stay (1)')).toHaveText([/Grace Mbeki/]);
    await expect(list.lines("Lines that can't be used (1)")).toHaveText([/not in People/]);
    await expectSound(page);
  });

  await test.step('it is saved, and the same list again changes nothing', async () => {
    await list.button('Save 1 change').click();
    await expect(list.heading('1 change saved')).toBeFocused();
    await list.button('Use another list').click();
    await list.choose(FIRST);
    await expect(list.main.getByText(/^Nothing to save/).first()).toBeVisible();
    await expect(list.button(/^Save/)).toHaveCount(0);
  });

  await test.step('a later list takes away what the first one gave', async () => {
    await list.button('Choose another file').click();
    await list.choose(SECOND);
    await expect(list.lines('To take away (1)')).toHaveText([/Ben Carter.*Data privacy/]);
    await atEverySize(page, () => expect(list.button('Save 1 change')).toBeVisible());
    await list.button('Save 1 change').click();
    await expect(list.main.getByText('1 taken away.')).toBeVisible();
    await expectSound(page);
  });
});

test('someone who may not enroll people is not shown the page', async ({ page, signInAs }) => {
  await signInAs('author');
  const list = new EnrolmentListPage(page);
  await page.goto(LIST_PATH);
  await expect(list.button('Choose a file')).toHaveCount(0);
});
