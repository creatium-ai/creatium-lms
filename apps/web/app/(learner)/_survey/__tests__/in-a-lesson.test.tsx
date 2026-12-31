import { act, cleanup, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { linkCourse } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { changed, done, ITEMS, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import { STARS } from '../../../../test/survey';
import { readSurvey } from '../../_client/survey';
import { CallsFrom, LEARNER_CALLS } from '../../_course/calls';
import { CourseView } from '../../_course/CourseView';
import { ItemView } from '../../_course/ItemView';
import { LessonsIn } from '../../_course/look';
import { PHONE } from '../../_themes/atlas/CourseSearch';
import { Inside } from '../../_themes/atlas/LessonBar';
import { Lesson } from '../../_themes/studio/Lesson';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_client/survey', () => ({
  readSurvey: vi.fn(),
  sendSurvey: vi.fn(),
  skipSurvey: vi.fn(),
}));

const PATHS = { signInPath: null, signOutPath: null };
const WHEN = '2026-12-05T10:00:00.000Z';
const finished = changed(outline({ state: 'completed', completedAt: WHEN }), done);
const added = changed(outline({ state: 'completed', completedAt: WHEN }), (item) =>
  item.id === ITEMS.game ? item : done(item),
);

const LOOKS: [string, (page: ReactNode) => ReactNode][] = [
  ['Paper, and Atlas on a computer', (page) => page],
  ['Atlas on a phone', (page) => <Inside enabled>{page}</Inside>],
  ['Room', (page) => <LessonsIn frame={Lesson}>{page}</LessonsIn>],
];
const lesson = (source: typeof finished, itemId: string = ITEMS.pricing) => (
  <ItemView outline={source} itemId={itemId} paths={PATHS} />
);
const show = (page: ReactNode) => act(async () => renderInTheme(<>{page}</>));
const cards = () => screen.queryAllByRole('region', { name: 'How was this course?' });

beforeEach(() => {
  resetNavigation('/courses/test');
  vi.stubGlobal('BroadcastChannel', undefined);
  vi.stubGlobal('matchMedia', (media: string) =>
    Object.assign(new EventTarget(), { media, matches: media === PHONE }),
  );
  vi.mocked(readSurvey)
    .mockReset()
    .mockResolvedValue({ ok: true, data: { survey: { withNames: false, questions: [STARS] } } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe.each(LOOKS)('in %s', (_name, inLook) => {
  it('is asked once on a lesson, when all of them are done', async () => {
    await show(inLook(lesson(finished)));
    expect(cards()).toHaveLength(1);
  });

  it('is asked once in a course that is one lesson', async () => {
    const course = linkCourse('on_confirm', { state: 'completed' });
    await show(inLook(<CourseView course={course} paths={PATHS} />));
    expect(cards()).toHaveLength(1);
  });

  it('is asked when someone marked the course as completed', async () => {
    const marked = { ...added, completedByHand: true };
    await show(inLook(lesson(marked)));
    expect(cards()).toHaveLength(1);
    cleanup();
    await show(inLook(lesson(marked, ITEMS.game)));
    expect(cards()).toHaveLength(0);
    cleanup();
    const single = { ...outline({ state: 'completed', completedAt: WHEN }), completedByHand: true };
    const [module] = single.modules;
    const only = { ...single, modules: [{ ...module!, items: module!.items.slice(0, 1) }] };
    await show(inLook(lesson(only, only.modules[0]!.items[0]!.id)));
    expect(cards()).toHaveLength(1);
  });

  it('is not asked while a lesson is still to do', async () => {
    await show(inLook(lesson(outline(), ITEMS.welcome)));
    await show(inLook(lesson(added)));
    expect(readSurvey).not.toHaveBeenCalled();
    expect(cards()).toHaveLength(0);
  });
});

it('is never read in a preview', async () => {
  await show(<CallsFrom value={{ ...LEARNER_CALLS }}>{lesson(finished)}</CallsFrom>);
  expect(readSurvey).not.toHaveBeenCalled();
  expect(cards()).toHaveLength(0);
});
