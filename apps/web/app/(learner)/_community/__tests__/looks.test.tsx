import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import { THEMES } from '../../_themes';
import { FrameTheme } from '../../_themes/same-theme';
import room from '../../_themes/studio/ui.module.css';
import paper from '../../_themes/paper/ui.module.css';
import { Empty } from '../Empty';
import { Loading } from '../Loading';
import { Page } from '../Page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
afterEach(cleanup);

describe.each(THEMES)('Community in $name', ({ id }) => {
  const title = id === 'studio' ? room.title : paper.title;

  it('has the title of the other pages in this look, and its empty card', () => {
    renderInTheme(
      <FrameTheme value={id}>
        <Page title="Community">
          <Empty isSearch={false} />
        </Page>
      </FrameTheme>,
    );
    expect(screen.getByRole('heading', { level: 1 }).className).toBe(title);
    expect(screen.getByRole('status').textContent).toBe('Nothing here yet');
  });

  it('has the same shape while it loads', () => {
    const { container } = renderInTheme(
      <FrameTheme value={id}>
        <Loading />
      </FrameTheme>,
    );
    expect(container.querySelector('h1')?.className).toBe(title);
    expect(container.querySelectorAll('li')).toHaveLength(4);
  });
});
