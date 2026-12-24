import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { seriousAxeViolations } from '../../../../test/axe';
import { renderMaker } from '../../../../test/render';
import { stubViewport } from '../../../../test/viewport';
import { AppShell } from '../AppShell';
import { EXAMPLE_NAV } from '../appShellExampleData';

const TABS = { keys: ['home', 'people'], more: 'More' };

const shell = (activeKey: string, chrome?: 'none') => (
  <AppShell
    nav={EXAMPLE_NAV}
    activeKey={activeKey}
    brand={<a href="#home">Brand</a>}
    title="Page"
    phoneTabs={TABS}
    chrome={chrome}
  >
    <p>Page body</p>
  </AppShell>
);

function renderAt(width: number, activeKey: string, chrome?: 'none') {
  stubViewport(width);
  return renderMaker(shell(activeKey, chrome));
}

const bar = () => screen.queryByRole('navigation', { name: /, main places$/ });
const more = () => screen.getByRole('button', { name: /^More/ });

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.style.overflow = '';
});

describe('the bar along the bottom of a phone', () => {
  it('has the chosen places, marks the open one, and has no serious axe violation', async () => {
    const { container } = renderAt(375, 'people');
    const links = within(bar() as HTMLElement).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('aria-current'))).toContain('page');
    expect(more()).not.toHaveAttribute('data-here');
    expect(await seriousAxeViolations(container)).toEqual([]);
  });

  it('marks More for a page that is only in the menu', () => {
    renderAt(375, 'somewhere-else');
    expect(more()).toHaveAttribute('data-here');
  });

  it('opens the whole menu from More and gives the focus back', async () => {
    renderAt(375, 'people');
    const user = userEvent.setup();
    await user.click(more());
    expect(screen.getByRole('dialog', { name: 'Menu' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(more()).toHaveFocus();
  });

  it('closes the menu when a page without one takes over, and lets that page scroll', async () => {
    const { rerender } = renderAt(375, 'people');
    await userEvent.click(more());
    expect(document.body.style.overflow).toBe('hidden');
    rerender(shell('people', 'none'));
    expect(document.body.style.overflow).toBe('');
    rerender(shell('people'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('is only for phones, and leaves a task that fills the screen alone', () => {
    const { unmount } = renderAt(1280, 'people');
    expect(bar()).toBeNull();
    unmount();
    renderAt(375, 'people', 'none');
    expect(bar()).toBeNull();
    expect(screen.getByText('Page body')).toBeInTheDocument();
  });
});
