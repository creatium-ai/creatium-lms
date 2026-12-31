import { cleanup } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import { loadBrand } from '../../../_api/brand';
import CatalogLoading from '../../learner/catalog/loading';
import AnalyticsLoading from '../../analytics/loading';
import SkillLoading from '../../skills/[skillId]/loading';
import { THEMES } from '../index';
import { loadingOf } from '../loading-of';
import { FrameTheme } from '../same-theme';
import type { LoadingScreen } from '../types';

vi.mock('../../../_api/brand', () => ({ loadBrand: vi.fn() }));
vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);

/** Every bar shimmers from its own moment, which says nothing about its shape. */
const DELAY = /animation-delay: [^;]+;/g;
/** React numbers its ids on, from one drawing to the next. */
const REACT_ID = /_r_\w+_/g;

function drawn(page: ReactElement): string {
  const { container } = renderInTheme(page);
  const html = container.innerHTML.replaceAll(DELAY, '').replaceAll(REACT_ID, 'id');
  cleanup();
  return html;
}

const courses = 'courses';
afterEach(cleanup);

describe.each(THEMES)('what a page shows while it loads, in $name', ({ id, Loading }) => {
  const shape = (screen: LoadingScreen) => drawn(<Loading screen={screen} hasCoach />);

  const inFrame = (page: ReactElement) => drawn(<FrameTheme value={id}>{page}</FrameTheme>);

  it('is the shape it names, in the theme of the frame, with no answer to wait for', () => {
    expect(inFrame(loadingOf(courses)())).toBe(shape(courses));
    expect(inFrame(CatalogLoading())).toBe(shape(courses));
    expect(loadBrand).not.toHaveBeenCalled();
  });

  it('is the real page of analytics and of a skill', () => {
    expect(inFrame(AnalyticsLoading())).toBe(shape('analytics'));
    expect(inFrame(SkillLoading())).toBe(shape('upskill'));
  });
});
