import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { changed, done, ITEMS, only, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import { STARS } from '../../../../test/survey';
import { ItemView } from '../../_course/ItemView';
import { LessonsIn } from '../../_course/look';
import { Lesson } from '../../_themes/studio/Lesson';

vi.mock('next/navigation', async () => {
  const { navigation, navigationMock } = await import('../../../../test/next-navigation');
  return { ...navigationMock, useRouter: () => navigation };
});

const paths = { signInPath: null, signOutPath: null };
const certificate = { name: 'Certificate' };
const looks = ['Paper', 'Room'];
const award = {
  certificateId: '180235fc-0193-4916-b8d9-9e99f4720ee7',
  company: 'Northwind',
  recipient: 'Amelia Rose',
  course: 'Listening and feedback',
  completedOn: '2026-01-31',
  expiresOn: null,
  status: 'valid',
};
const completed = { state: 'completed', completedAt: '2026-01-31T09:00:00.000Z' } as const;
const marked = { ...only(ITEMS.pricing), ...completed, completedByHand: true };
const learned = { ...changed(only(ITEMS.pricing), done), ...completed };

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => new EventTarget());
  vi.stubGlobal('fetch', async (url: string) =>
    url.endsWith('/certificate') ? Response.json(award) : new Response(null, { status: 404 }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function show(
  theme: string,
  source: ReturnType<typeof outline>,
  itemId: string = ITEMS.pricing,
) {
  const item = <ItemView outline={source} itemId={itemId} paths={paths} />;
  await act(async () =>
    renderInTheme(theme === 'Room' ? <LessonsIn frame={Lesson}>{item}</LessonsIn> : item),
  );
}

it.each(looks)('keeps the certificate and feedback on an optional lesson in %s', async (theme) => {
  const survey = { withNames: false, questions: [STARS] };
  vi.stubGlobal('fetch', async (url: string) =>
    Response.json(url.endsWith('/survey') ? { survey } : award),
  );
  const source = changed(
    outline({ ...completed, itemCounts: { total: 3, completed: 3 } }),
    (item) => (item.id === ITEMS.pricing ? { ...item, optional: true } : done(item)),
  );
  for (const id of [ITEMS.welcome, ITEMS.pricing]) {
    await show(theme, source, id);
    expect(screen.getAllByRole('button', certificate)).toHaveLength(1);
    expect(screen.getAllByText(STARS.text)).toHaveLength(1);
    cleanup();
  }
});

it.each([
  ['Paper', 'marked by hand', marked],
  ['Paper', 'finished by the learner', learned],
  ['Room', 'marked by hand', marked],
  ['Room', 'finished by the learner', learned],
])('is offered once in %s when the only lesson is %s', async (theme, _how, source) => {
  await show(theme, source);
  expect(await screen.findAllByRole('button', certificate)).toHaveLength(1);
});

it.each(looks)('is not looked for in %s before the course is done', async (theme) => {
  await show(theme, outline());
  expect(screen.queryByRole('button', certificate)).toBeNull();
});
