import { expect, test } from '../../../fixtures/test';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { LOOKS } from './looks';
import { turnOn, write } from './messages-api';
import { takePicture } from './take-picture';

const MESSAGES = '/learner/messages';
const HELLO = 'Hello Mara, can I swap my shift on Friday?';
const ANSWER = 'Yes. Pick another one in the plan: https://example.test/shifts';
const THANKS = 'Thank you, I took Thursday.';
const NEWS = 'Good. See you then.';

test.skip(noMockApi, 'signs in through the mock API');

for (const { look, theme } of LOOKS) {
  test(`pictures of a first message in ${look}`, async ({ page, request, signInAs }) => {
    const main = page.getByRole('main');
    const admin = await signInAs('it-admin');
    await pickTheme(request, admin, theme);
    await turnOn(request, admin);
    await signInAs('learner');
    await page.goto(MESSAGES);
    await expect(main.getByText('No messages yet')).toBeVisible();
    await takePicture(page, `messages-1-empty-list-${look}`);

    await main.getByRole('link', { name: 'New message' }).click();
    const course = main.getByRole('link', { name: 'Safety at work' });
    await expect(course).toBeVisible();
    await takePicture(page, `messages-2-new-message-${look}`);

    await course.click();
    const person = main.getByRole('link', { name: /^Mara Voss/ });
    await expect(person).toBeVisible();
    await takePicture(page, `messages-3-people-${look}`);

    await person.click();
    const words = main.getByRole('textbox', { name: 'Message' });
    await words.fill(HELLO);
    await expect(main.getByText(/Admins can’t open your messages/)).toBeVisible();
    await takePicture(page, `messages-4-first-message-${look}`);

    await main.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(main.getByRole('log')).toContainText(HELLO);
    await takePicture(page, `messages-5-sent-${look}`);
  });

  test(`pictures of a conversation in ${look}`, async ({ page, request, signInAs }) => {
    const main = page.getByRole('main');
    const button = (name: string) => main.getByRole('button', { name, exact: true });
    const admin = await signInAs('it-admin');
    await pickTheme(request, admin, theme);
    await turnOn(request, admin);
    const author = await signInAs('author');
    const learner = await signInAs('learner');
    await write(request, learner, 'author', HELLO);
    await write(request, author, 'learner', ANSWER);
    await write(request, learner, 'author', THANKS);
    await write(request, author, 'learner', NEWS);

    await page.goto(MESSAGES);
    const row = main.getByRole('link', { name: /^Mara Voss.*Unread/ });
    await expect(row).toBeVisible();
    await takePicture(page, `messages-6-list-${look}`);

    await row.click();
    await expect(main.getByRole('log')).toContainText(NEWS);
    await takePicture(page, `messages-7-conversation-${look}`);

    await button('Actions for a message from Mara Voss').last().click();
    await page.getByRole('menuitem', { name: 'Report' }).click();
    const question = page.getByRole('alertdialog', { name: 'Report this message?' });
    await expect(question).toBeVisible();
    await takePicture(page, `messages-8-report-${look}`);
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(question).toHaveCount(0);

    await button('Block').click();
    const blocked = main.getByText('You blocked this person. They can’t write to you.');
    await expect(blocked).toBeVisible();
    await expect(button('Unblock')).toBeEnabled();
    await takePicture(page, `messages-9-blocked-${look}`, blocked);

    await main.getByRole('link', { name: 'Back to messages' }).click();
    await button('Turn off').click();
    const off = main.getByText('Messages are off for you. Nobody can write to you.');
    await expect(off).toBeVisible();
    await expect(button('Turn on')).toBeEnabled();
    await takePicture(page, `messages-10-off-for-me-${look}`, off);
  });
}
