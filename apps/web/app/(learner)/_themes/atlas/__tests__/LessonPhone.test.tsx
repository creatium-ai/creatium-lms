import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { launchedCourse, LAUNCH_ID } from '../../../../../test/learning';
import { resetNavigation } from '../../../../../test/next-navigation';
import { changed, inOrder, ITEMS, outline } from '../../../../../test/outline';
import { renderInTheme } from '../../../../../test/render';
import { CallsFrom, LEARNER_CALLS } from '../../../_course/calls';
import { CourseView } from '../../../_course/CourseView';
import { ItemView } from '../../../_course/ItemView';
import type { PageDoc } from '@open-lms/contracts';
import { PHONE } from '../CourseSearch';
import { Inside } from '../LessonBar';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);

const PATHS = { signInPath: null, signOutPath: null };
const ALL = 'All lessons';
const COACH = 'Start coaching';
const heading = () => screen.getByRole('heading', { level: 1 });
const button = (name: string) => screen.getByRole('button', { name });

beforeEach(() => {
  resetNavigation('/courses/test');
  vi.stubGlobal('matchMedia', (media: string) =>
    Object.assign(new EventTarget(), { media, matches: media === PHONE }),
  );
  vi.stubGlobal('BroadcastChannel', undefined);
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function show(itemId: string, source = outline()) {
  renderInTheme(
    <Inside enabled>
      <ItemView outline={source} itemId={itemId} paths={PATHS} />
    </Inside>,
  );
}

it('puts the existing sheet and lesson number next to Back', () => {
  show(ITEMS.objections);
  const bar = screen.getByText('2 of 4').parentElement!;
  expect(within(bar).getByRole('link', { name: 'Back to Sales onboarding' })).toBeTruthy();
  expect(heading().textContent).toBe('Price objections');
  const more = within(bar).getByLabelText(ALL);
  expect(bar.contains(more)).toBe(true);
  expect(more.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(more);
  const list = document.getElementById(more.getAttribute('aria-controls')!)!;
  expect(list.dataset.open).toBe('true');
  expect(list.querySelector('[aria-current]')?.textContent).toContain(heading().textContent);
  fireEvent.click(more);
  expect(list.dataset.open).toBe('false');
});

it('keeps a locked lesson and its way back to the next open lesson', () => {
  show(ITEMS.pricing, inOrder());
  expect(screen.getByText('3 of 4')).toBeTruthy();
  expect(
    screen.getByRole('link', { name: 'Go to Price objections' }).getAttribute('href'),
  ).toContain(ITEMS.objections);
  expect(document.querySelector('iframe')).toBeNull();
});

it('uses the course picture on a package before it opens', () => {
  show(ITEMS.game);
  expect(screen.getByText('4 of 4')).toBeTruthy();
  expect(document.querySelector('[data-cover]')).toBeTruthy();
  expect(document.querySelector('iframe')).toBeNull();
});

const PRACTICE = [
  ['coach', 'Coach', COACH],
  ['roleplay', 'Roleplay', 'Start roleplay'],
] as const;

it.each(PRACTICE)('shows the type and Optional in the phone bar for %s', (kind, name) => {
  const completion = { rule: 'on_result' } as const;
  const source = changed(outline({ coverVersion: '1' }), (item) =>
    item.id === ITEMS.pricing ? { ...item, kind, completion, optional: true } : item,
  );
  show(ITEMS.pricing, source);
  expect(screen.getByText(`${name} · Optional`, { selector: '[data-practice] > p' })).toBeTruthy();
});

it.each(PRACTICE)(
  'keeps %s idle until pressed and opens the existing stage',
  async (kind, name, start) => {
    const launchPractice = vi.fn().mockResolvedValue({
      ok: true,
      data: {
        launchId: LAUNCH_ID,
        launchUrl: 'https://practice.example.org/run',
        signedPacket: null,
      },
    });
    renderInTheme(
      <Inside enabled>
        <CallsFrom value={{ ...LEARNER_CALLS, launchPractice }}>
          <CourseView course={launchedCourse(kind)} paths={PATHS} />
        </CallsFrom>
      </Inside>,
    );
    expect(screen.getByText(name, { selector: '[data-practice] > p' })).toBeTruthy();
    expect(document.querySelector('[data-cover]')).toBeTruthy();
    expect(screen.getByText(/microphone and camera/)).toBeTruthy();
    expect(launchPractice).not.toHaveBeenCalled();
    await act(async () => void fireEvent.click(button(start)));
    expect(launchPractice).toHaveBeenCalledOnce();
    expect(document.querySelector('iframe')?.title).toBe(heading().textContent);
    expect(button('Close')).toBeTruthy();
  },
);

it('counts no lessons in a course that has none', () => {
  const course = { ...launchedCourse('coach'), kind: null, activity: null };
  renderInTheme(
    <Inside enabled>
      <CourseView course={course} paths={PATHS} />
    </Inside>,
  );
  expect(screen.getByRole('link', { name: 'Back to Courses' })).toBeTruthy();
  expect(screen.queryByText('1 of 1')).toBeNull();
});

const cell = {
  type: 'tableCell' as const,
  attrs: { colwidth: [700] },
  content: [{ type: 'paragraph' as const }],
};
const doc: PageDoc = {
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'First line' }] },
    { type: 'image', attrs: { pictureId: 'first', alt: 'Desk', size: 'small', side: 'end' } },
    { type: 'table', content: [{ type: 'tableRow', content: [cell] }] },
    {
      type: 'embed',
      attrs: { url: 'https://lesson.example.org/', title: 'Activity', height: 'small' },
    },
    { type: 'package' },
  ],
};

it('keeps the editor image, scrollable table, embed and idle package in the article', async () => {
  const source = changed(outline(), (item) =>
    item.id === ITEMS.game ? { ...item, hasPage: true } : item,
  );
  const readItemPage = vi.fn().mockResolvedValue({ ok: true, data: { page: doc } });
  const launchItem = vi.fn();
  renderInTheme(
    <Inside enabled>
      <CallsFrom value={{ ...LEARNER_CALLS, readItemPage, launchItem }}>
        <ItemView outline={source} itemId={ITEMS.game} paths={PATHS} />
      </CallsFrom>
    </Inside>,
  );
  const page = within(await screen.findByRole('article'));
  expect(page.getByText('First line')).toBeTruthy();
  expect(page.getByAltText('Desk').getAttribute('data-size')).toBe('small');
  expect(page.getByRole('table').parentElement?.tabIndex).toBe(0);
  expect(page.getByTitle('Activity')).toBeTruthy();
  expect(page.getByRole('button', { name: 'Start the lesson' })).toBeTruthy();
  expect(launchItem).not.toHaveBeenCalled();
});
