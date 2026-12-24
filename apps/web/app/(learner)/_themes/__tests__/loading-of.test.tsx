import { cleanup } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import { loadBrand } from '../../../_api/brand';
import AnalyticsLoading from '../../analytics/loading';
import SkillLoading from '../../skills/[skillId]/loading';
import { THEMES } from '../index';
import { loadingOf } from '../loading-of';
import type { LoadingScreen } from '../types';

vi.mock('../../../_api/brand', () => ({ loadBrand: vi.fn() }));
vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);

const PLAIN = { look: null, logo: null, background: null, theme: null };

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

beforeEach(() => vi.mocked(loadBrand).mockResolvedValue(PLAIN));
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe.each(THEMES)('what a page shows while it loads, in $name', ({ id, Loading }) => {
  const shape = (screen: LoadingScreen) => drawn(<Loading screen={screen} hasCoach />);

  it('is the shape it names, in the theme that was picked', async () => {
    vi.mocked(loadBrand).mockResolvedValue({ ...PLAIN, theme: id });
    expect(drawn(await loadingOf('courses')())).toBe(shape('courses'));
  });

  it('is the theme of the install while none was picked', async () => {
    vi.stubEnv('LEARNER_THEME', id);
    expect(drawn(await loadingOf('home')())).toBe(shape('home'));
  });

  it('is the real page of analytics and of a skill', async () => {
    vi.mocked(loadBrand).mockResolvedValue({ ...PLAIN, theme: id });
    expect(drawn(await AnalyticsLoading())).toBe(shape('analytics'));
    expect(drawn(await SkillLoading())).toBe(shape('upskill'));
  });
});
