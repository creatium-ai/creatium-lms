import { expect, test } from '../../../fixtures/learner';
import { captionElsewhere } from '../../../helpers/captions-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES, UPLOADED_VIDEO } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

const OURS = {
  name: 'ours.srt',
  mimeType: 'text/plain',
  buffer: Buffer.from('1\n00:00:01,000 --> 00:00:02,000\nOurs\n'),
};

/** The browser notes each refusal, and here they are what is looked at. */
const CLASHES = [/HTTP 409: .*\/admin-api\/videos\/[^/]+\/captions\/de/, /status of 409/];

test.skip(noMockApi, 'signs in through the mock API');

test('captions a colleague added meanwhile are not replaced or removed unseen', async ({
  pageExpecting,
  signInAs,
  request,
}) => {
  const page = await pageExpecting(CLASHES);
  const courses = new CoursesPage(page);
  const told = (text: RegExp) => page.getByRole('alert').filter({ hasText: text });
  const token = await signInAs('author');
  await courses.openCourse(COURSES.uploaded);
  await courses.link('Captions').click();
  await expect(courses.main.getByText('No captions yet')).toBeVisible();
  const elsewhere = (text: string) =>
    captionElsewhere(request, token, { videoId: UPLOADED_VIDEO, language: 'de', text });
  const remove = async () => {
    await courses.button('Remove: German').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
  };

  await test.step('adding a language the list does not have yet', async () => {
    await courses.button(/^Language/).click();
    await page.getByRole('option', { name: 'German', exact: true }).click();
    await courses.main.locator('form input[type="file"]').setInputFiles(OURS);
    await elsewhere('Theirs');
    await courses.button('Add captions').click();
    await expect(told(/^Captions in German were added after/)).toBeInViewport();
    await expect(courses.button('Replace: German')).toBeVisible();
    await expectSound(page);
  });

  await test.step('removing what was replaced since', async () => {
    await elsewhere('Theirs, corrected');
    await remove();
    await expect(told(/so they were not removed/)).toBeInViewport();
  });

  await test.step('replacing what the list shows now', async () => {
    const choosing = page.waitForEvent('filechooser');
    await courses.button('Replace: German').click();
    await (await choosing).setFiles(OURS);
    await expect(courses.main.getByText('German replaced.')).toBeVisible();
    await remove();
    await expect(courses.main.getByText('No captions yet')).toBeVisible();
  });
});

test('a file chosen again after a lost answer is done, and never goes over a colleague’s', async ({
  pageExpecting,
  signInAs,
  request,
}) => {
  const page = await pageExpecting([/Failed to load resource/, /captions\/de/]);
  const courses = new CoursesPage(page);
  const token = await signInAs('author');
  const elsewhere = (text: string) =>
    captionElsewhere(request, token, { videoId: UPLOADED_VIDEO, language: 'de', text });
  const replace = async () => {
    const choosing = page.waitForEvent('filechooser');
    await courses.button('Replace: German').click();
    await (await choosing).setFiles(OURS);
  };
  /** The next file arrives, and the browser never hears of it. */
  const loseAnswer = (then?: () => Promise<void>) =>
    page.route(
      '**/admin-api/videos/*/captions/de*',
      async (route) => {
        await route.fetch();
        await then?.();
        await route.abort();
      },
      { times: 1 },
    );
  await elsewhere('An old one');
  await courses.openCourse(COURSES.uploaded);
  await courses.link('Captions').click();

  await test.step('it had arrived', async () => {
    await loseAnswer();
    await replace();
    await expect(courses.main.getByText(/the old file or the new one/)).toBeVisible();
    await replace();
    await expect(courses.main.getByText('German replaced.')).toBeVisible();
  });

  await test.step('a colleague saved another one right after it', async () => {
    await loseAnswer(() => elsewhere('Theirs'));
    await replace();
    await expect(courses.main.getByText(/the old file or the new one/)).toBeVisible();
    await replace();
    await expect(courses.main.getByText(/^German has another file now/)).toBeInViewport();
    await expectSound(page);
    await replace();
    await expect(courses.main.getByText('German replaced.')).toBeVisible();
  });
});

test('what was open before the page was drawn again never touches a colleague’s newer file', async ({
  pageExpecting,
  signInAs,
  request,
}) => {
  const page = await pageExpecting(CLASHES);
  const courses = new CoursesPage(page);
  const token = await signInAs('author');
  const elsewhere = (text: string) =>
    captionElsewhere(request, token, { videoId: UPLOADED_VIDEO, language: 'de', text });
  const german = courses.button('Replace: German');
  const pick = async () => {
    const choosing = page.waitForEvent('filechooser');
    await german.click();
    return choosing;
  };
  const isRefused = async () => {
    await expect(courses.main.getByText(/changed (or removed )?after you opened/)).toBeVisible();
  };
  /** A change of our own, whose fresh page comes only once a colleague has saved another file. */
  const changeThen = async (openSomething: () => Promise<void>) => {
    let give = (): void => undefined;
    const held = new Promise<void>((resolve) => (give = resolve));
    await page.route(
      /\/captions\?_rsc=/,
      async (route) => {
        await held;
        await route.continue();
      },
      { times: 1 },
    );
    const drawnAgain = page.waitForResponse(/\/captions\?_rsc=/);
    await (await pick()).setFiles(OURS);
    await expect(courses.main.getByText('German replaced.')).toBeVisible();
    await openSomething();
    await elsewhere('Theirs');
    give();
    await (await drawnAgain).finished();
  };
  await elsewhere('An old one');
  await courses.openCourse(COURSES.uploaded);
  await courses.link('Captions').click();

  await test.step('the question', async () => {
    const question = page.getByRole('alertdialog');
    await changeThen(async () => {
      await courses.button('Remove: German').click();
      await expect(question).toBeVisible();
    });
    await question.getByRole('button', { name: 'Remove' }).click();
    await isRefused();
    await expect(german).toBeVisible();
  });

  await test.step('the file picker', async () => {
    let choose = (): Promise<void> => Promise.resolve();
    await changeThen(async () => {
      const picker = await pick();
      choose = () => picker.setFiles(OURS);
    });
    await choose();
    await isRefused();
  });
});
