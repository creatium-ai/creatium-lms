import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { revalidatePath } from 'next/cache';
import { type JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../test/courses';
import { renderInTheme } from '../../../../test/render';
import { fetchContextPolicy, saveContextPolicy } from '../../../_api/context-policy';
import { changeCourseEmails, fetchCourseEmails } from '../../../_api/course-emails';
import { loadCourseCategories, renameCourseCategory } from '../../../_api/courses';
import { CAPTIONS_COPY } from '../courses/_captions/captions-copy';
import { CaptionsScreen } from '../courses/_captions/CaptionsScreen';
import { Renaming } from '../courses/_category/Renaming';
import { useRenaming } from '../courses/_category/useRenaming';
import { MayReadScreen } from '../courses/_mayread/MayReadScreen';
import { CourseEmailsCard } from '../settings/email/_course-emails/CourseEmailsCard';

// The server actions run as they are: only what they ask the LMS, and what Next.js does after
// them, is made up. A page left behind is dropped by either of the two calls to Next.js.
const router = { refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../_api/course-emails', () => ({
  changeCourseEmails: vi.fn(),
  fetchCourseEmails: vi.fn(),
}));
vi.mock('../../../_api/context-policy', () => ({
  fetchContextPolicy: vi.fn(),
  saveContextPolicy: vi.fn(),
}));
vi.mock('../../../_api/courses', async (original) => ({
  ...(await original<object>()),
  loadCourseCategories: vi.fn(),
  renameCourseCategory: vi.fn(),
}));

const timesDropped = () =>
  router.refresh.mock.calls.length + vi.mocked(revalidatePath).mock.calls.length;

type Answer = () => unknown;
const cut: Answer = () => {
  throw new TypeError('connection lost');
};

interface Screen {
  screen: JSX.Element;
  /** Presses what saves. */
  press: () => Promise<void>;
  /** The call that saves, and the one after it where the answer to that is lost. */
  save: (answer: Answer) => void;
  after?: (answer: Answer) => void;
  saved: Answer;
  refused: Answer;
}

const click = (role: string, name: string) => userEvent.click(screen.getByRole(role, { name }));
const answers =
  (mock: unknown) =>
  (answer: Answer): void => {
    vi.mocked(mock as () => Promise<unknown>).mockImplementation(async () => answer());
  };
const FORBIDDEN: Answer = () => ({ ok: false, kind: 'forbidden' });

const EMAILS = { enabled: false, problem: null, notSent: 0, unsure: 0 };
const emails: Screen = {
  screen: <CourseEmailsCard current={EMAILS} />,
  press: () => click('switch', 'Course emails'),
  save: answers(changeCourseEmails),
  after: answers(fetchCourseEmails),
  saved: () => ({ ok: true, data: { ...EMAILS, enabled: true } }),
  refused: FORBIDDEN,
};

const COACH = { id: COURSE_ID, title: 'Giving feedback', kind: 'coach', allowed: [] } as const;
const policyOf = (allowedFields: string[]) => ({ ok: true, data: { allowedFields } });
const mayRead: Screen = {
  screen: <MayReadScreen view={{ kind: 'item', item: { ...COACH, allowed: [] } }} />,
  press: async () => {
    answers(fetchContextPolicy)(() => policyOf([]));
    await click('switch', 'Teams');
  },
  save: answers(saveContextPolicy),
  saved: () => policyOf(['team']),
  refused: FORBIDDEN,
};

function Categories(): JSX.Element {
  const renaming = useRenaming();
  return (
    <>
      <button onClick={() => renaming.ask('Safety first')}>Open</button>
      <Renaming renaming={renaming} />
    </>
  );
}
const category: Screen = {
  screen: <Categories />,
  press: async () => {
    await click('button', 'Open');
    await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), ' again');
    await click('button', 'Rename');
  },
  save: answers(renameCourseCategory),
  // After a lost answer the browser asks for its lists to be drawn anew, and nothing else.
  after: (answer) => vi.mocked(revalidatePath).mockImplementationOnce(() => void answer()),
  saved: () => ({ ok: true, data: { category: 'Safety first again', courses: 1, merged: false } }),
  refused: FORBIDDEN,
};

const VIDEO = '55555555-5555-4555-8555-555555555501';
const LIST = `/admin-api/videos/${VIDEO}/captions`;
const send = { change: vi.fn<Answer>(), read: vi.fn<Answer>() };
const captions: Screen = {
  screen: (
    <CaptionsScreen
      course={{ id: COURSE_ID, title: 'Renewals' }}
      videoId={VIDEO}
      captions={{ languages: ['de'], savedAt: { de: '2026-12-01T09:00:00.000Z' } }}
    />
  ),
  press: async () => {
    await click('button', `${CAPTIONS_COPY.remove}: German`);
    const question = within(await screen.findByRole('alertdialog'));
    await userEvent.click(question.getByRole('button', { name: CAPTIONS_COPY.remove }));
  },
  save: answers(send.change),
  after: answers(send.read),
  saved: () => Response.json({ languages: [], savedAt: {} }),
  refused: () => Response.json({ error: { code: 'forbidden' } }, { status: 403 }),
};

const SCREENS: [string, Screen][] = [
  ['the switch for course emails', emails],
  ['what a coach may read', mayRead],
  ['the name of a category', category],
  ['the captions of a video', captions],
];
const READ_AFTER = SCREENS.filter(([, one]) => one === emails || one === captions);

/** An answer that comes when it is let go, and whether it was asked for. */
function held(answer: Answer) {
  const asked = vi.fn();
  let letGo = (): void => undefined;
  const gate = new Promise<void>((resolve) => (letGo = resolve));
  return {
    asked,
    letGo: () => letGo(),
    answer: async () => {
      asked();
      await gate;
      return answer();
    },
  };
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.resetAllMocks();
  answers(loadCourseCategories)(() => [{ category: 'Safety first', count: 1, courses: [] }]);
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) =>
    path === LIST && (init?.method ?? 'GET') === 'GET' ? send.read() : send.change(),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Presses, leaves while the save is on its way, and lets its answer come. */
async function leaveWhileItSaves({ screen: shown, press, save }: Screen, answer: Answer) {
  const slow = held(answer);
  save(slow.answer);
  renderInTheme(shown);
  await press();
  await waitFor(() => expect(slow.asked).toHaveBeenCalled());
  cleanup();
  expect(timesDropped()).toBe(0);
  slow.letGo();
}

describe('a page left while a change is on its way is not brought back as it was', () => {
  it.each(SCREENS)('when no answer comes to the change: %s', async (_name, one) => {
    one.after?.(cut);
    await leaveWhileItSaves(one, cut);
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
  });

  it.each(READ_AFTER)('when what is saved cannot be read either: %s', async (_name, one) => {
    const slow = held(cut);
    one.save(cut);
    one.after?.(slow.answer);
    renderInTheme(one.screen);
    await one.press();
    await waitFor(() => expect(slow.asked).toHaveBeenCalled());
    cleanup();
    expect(timesDropped()).toBe(0);
    slow.letGo();
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
  });

  it.each(SCREENS)('when it was saved: %s', async (_name, one) => {
    await leaveWhileItSaves(one, one.saved);
    await waitFor(() => expect(timesDropped()).toBeGreaterThan(0));
  });

  it.each(SCREENS)('but is kept when it was refused: %s', async (_name, one) => {
    await leaveWhileItSaves(one, one.refused);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(timesDropped()).toBe(0);
  });
});
