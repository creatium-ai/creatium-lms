import { cleanup, screen } from '@testing-library/react';
import type { JSX } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { attemptProgress } from '../../../../test/learning';
import { changed, ITEMS, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyItem } from '../../../_api/my-outline';
import { Lesson } from '../../_themes/studio/Lesson';
import { OneLesson } from '../Curriculum';
import { CurriculumRow } from '../CurriculumRow';
import { itemsOf, playableOf } from '../outline-model';
import { ProgressBar } from '../ProgressBar';
import { shareOf } from '../use-course';

afterEach(cleanup);

/** A cmi5 lesson that still needs a pass reports all of its progress, and is not done. */
const FAILED_CMI5 = { kind: 'cmi5', durationSeconds: null } as const;

const itemAt = (state: MyItem['state'], over: Partial<MyItem> = {}): MyItem => {
  const attempt = attemptProgress({ progress: 1 });
  const all = changed(outline(), (item) => ({ ...item, state, attempt, ...over }) as MyItem);
  return itemsOf(all).find(({ id }) => id === ITEMS.objections)!;
};

const PLACES: Record<string, (item: MyItem) => JSX.Element> = {
  'a line of the curriculum': (item) => <CurriculumRow lesson={item} href="/x" isCurrent={false} />,
  'the sheet of a single lesson': (item) => <OneLesson lesson={item} href="/x" />,
  'the line under a lesson of the Room': (item) => (
    <Lesson
      title={item.title}
      lesson={playableOf(outline(), item)}
      back={{ title: 'Course', href: '/x' }}
    >
      The player
    </Lesson>
  ),
  'the bar under a player': (item) => <ProgressBar value={shareOf(item)} target={null} />,
};

/** The full part of a ring or a bar: every way it can say all of it. */
const FULL = '[stroke-dasharray="100 100"], [aria-valuenow="100"], [style*="width: 100%"]';

describe.each([
  ['a video', {}],
  ['a cmi5 lesson that was completed and then failed', FAILED_CMI5],
])('%s', (_kind, over) => {
  it.each(Object.entries(PLACES))('%s is not at 100% until the lesson is done', (_name, place) => {
    const { container } = renderInTheme(place(itemAt('in_progress', over)));
    expect(screen.getAllByText(/99%/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/100%/)).toBeNull();
    expect(container.querySelector(FULL)).toBeNull();
  });
});

it('is all of it once the lesson is done', () => {
  expect(shareOf(itemAt('completed'))).toBe(1);
  renderInTheme(PLACES['the bar under a player']!(itemAt('completed')));
  expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');
});
