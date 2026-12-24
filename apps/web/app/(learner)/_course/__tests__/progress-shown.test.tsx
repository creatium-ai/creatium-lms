import { cleanup, screen } from '@testing-library/react';
import type { JSX } from 'react';
import { afterEach, expect, it } from 'vitest';
import { attemptProgress } from '../../../../test/learning';
import { changed, ITEMS, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyItem } from '../../../_api/my-outline';
import { OneLesson } from '../Curriculum';
import { CurriculumRow } from '../CurriculumRow';
import { itemsOf } from '../outline-model';
import { OutlineRow } from '../OutlineRow';
import { ProgressBar } from '../ProgressBar';
import { shareOf } from '../use-course';

afterEach(cleanup);

const itemAt = (state: MyItem['state']): MyItem => {
  const attempt = attemptProgress({ progress: 1 });
  const all = changed(outline(), (item) => ({ ...item, state, attempt }));
  return itemsOf(all).find(({ id }) => id === ITEMS.objections)!;
};

const PLACES: Record<string, (item: MyItem) => JSX.Element> = {
  'a line of the curriculum': (item) => <CurriculumRow lesson={item} href="/x" isCurrent={false} />,
  'the sheet of a single lesson': (item) => <OneLesson lesson={item} href="/x" />,
  'a line of the outline': (item) => <OutlineRow item={item} courseId="x" isCurrent={false} />,
  'the bar under a player': (item) => <ProgressBar value={shareOf(item)} target={null} />,
};

/** The full part of a ring or a bar: every way it can say all of it. */
const FULL = '[stroke-dasharray="100 100"], [aria-valuenow="100"], [style*="width: 100%"]';

it.each(Object.entries(PLACES))('%s is not at 100% until the lesson is done', (_name, place) => {
  const { container } = renderInTheme(place(itemAt('in_progress')));
  expect(screen.getAllByText(/99%/).length).toBeGreaterThan(0);
  expect(screen.queryByText(/100%/)).toBeNull();
  expect(container.querySelector(FULL)).toBeNull();
});

it('is all of it once the lesson is done', () => {
  expect(shareOf(itemAt('completed'))).toBe(1);
  renderInTheme(PLACES['the bar under a player']!(itemAt('completed')));
  expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');
});
