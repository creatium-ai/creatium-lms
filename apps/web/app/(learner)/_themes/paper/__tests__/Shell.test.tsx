import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Fragment } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import type { LearnerPerson } from '../../types';
import { Shell } from '../Shell';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);

const LEARNER: LearnerPerson = { name: 'Li Wei', hasAdminAccess: false };
const BRAND = { logo: 'Example', picture: null, owner: 'Example' };
const frame = (person: LearnerPerson | null, signOutPath: string | null = null, page = 'One') => (
  <Shell person={person} brand={BRAND} look={null} background={null} signOutPath={signOutPath}>
    <h1>{page}</h1>
  </Shell>
);

const accountButton = () => screen.getByText('Li Wei, open menu').closest('summary')!;

beforeEach(() => resetNavigation('/learner'));
afterEach(cleanup);

describe('the Paper frame', () => {
  it("shows the organisation's own picture when it has one", () => {
    const { container } = renderInTheme(
      <Shell person={LEARNER} brand={BRAND} look={null} background="/own?v=1" signOutPath={null}>
        <h1>One</h1>
      </Shell>,
    );
    const shell = container.querySelector<HTMLElement>('[data-picture="own"]');
    expect(shell?.style.getPropertyValue('--picture')).toBe('url("/own?v=1")');
  });

  it.each([null, '/picture?v=2'])(
    'uses the same light ground with or without a picture: %s',
    (background) => {
      const look = { mainColor: '#FFE600', accentColor: '#FFF59D' };
      const { container } = renderInTheme(
        <Shell
          person={LEARNER}
          brand={BRAND}
          look={look}
          background={background}
          signOutPath={null}
        >
          <h1>One</h1>
        </Shell>,
      );
      const shell = container.querySelector<HTMLElement>('[data-company-look]');
      expect(shell?.style.getPropertyValue('--veil')).toBe('rgb(255 255 255 / 86%)');
      expect(shell?.hasAttribute('data-picture')).toBe(background !== null);
    },
  );

  it('has the phone button in the bar of the home, and on no other page', () => {
    const page = (
      <Shell
        person={LEARNER}
        brand={BRAND}
        look={null}
        background={null}
        signOutPath={null}
        phone={<button type="button">Mobile app</button>}
      >
        <h1>One</h1>
      </Shell>
    );
    const { rerender } = renderInTheme(page);
    expect(within(screen.getByRole('banner')).getByText('Mobile app')).toBeTruthy();
    navigation.pathname = '/courses/abc';
    rerender(<Fragment>{page}</Fragment>);
    expect(screen.queryByText('Mobile app')).toBeNull();
  });

  it('has one banner and one main landmark, with the page inside main', () => {
    renderInTheme(frame(LEARNER));
    expect(screen.getAllByRole('banner')).toHaveLength(1);
    expect(within(screen.getByRole('main')).getByRole('heading', { level: 1 })).toBeTruthy();
  });

  it('starts with a skip link that moves focus to the page', async () => {
    renderInTheme(frame(LEARNER));
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Skip to content' }));
    await userEvent.keyboard('{Enter}');
    expect(document.activeElement).toBe(screen.getByRole('main'));
  });

  it('moves focus to the page after going to another page', () => {
    const { rerender } = renderInTheme(frame(LEARNER));
    navigation.pathname = '/courses/abc';
    rerender(frame(LEARNER, null, 'Two'));
    expect(document.activeElement).toBe(screen.getByRole('main'));
  });

  it.each([
    ['/learner', 'Home', 'page'],
    ['/skills/abc', 'Home', 'true'],
    ['/courses', 'Courses', 'page'],
    ['/courses/abc', 'Courses', 'true'],
    ['/analytics', 'Progress', 'page'],
  ])('on %s it marks %s', (path, name, current) => {
    navigation.pathname = path;
    renderInTheme(frame(LEARNER));
    const marked = screen.getAllByRole('link').filter((link) => link.hasAttribute('aria-current'));
    expect(marked.map((link) => link.textContent)).toEqual([name]);
    expect(marked[0]?.getAttribute('aria-current')).toBe(current);
  });

  it.each(['/settings', '/connections/return'])('marks nothing on %s', (path) => {
    navigation.pathname = path;
    renderInTheme(frame(LEARNER));
    expect(document.querySelector('[aria-current]')).toBeNull();
  });
});

describe('the account menu', () => {
  it('has a way to the admin area only with admin access', () => {
    renderInTheme(frame({ ...LEARNER, hasAdminAccess: true }));
    expect(screen.getByText('Admin area').getAttribute('href')).toBe('/admin');
    cleanup();
    renderInTheme(frame(LEARNER));
    expect(screen.queryByText('Admin area')).toBeNull();
  });

  it('has "Sign out" only once that route exists', () => {
    renderInTheme(frame(LEARNER));
    expect(screen.queryByText('Sign out')).toBeNull();
    cleanup();
    renderInTheme(frame(LEARNER, '/sign-out'));
    const form = screen.getByText('Sign out').closest('form');
    expect([form?.getAttribute('action'), form?.method]).toEqual(['/sign-out', 'post']);
  });

  it('closes on Escape and on a press outside', () => {
    renderInTheme(frame(LEARNER));
    const menu = accountButton().parentElement as HTMLDetailsElement;
    menu.open = true;
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(menu.open).toBe(false);
    menu.open = true;
    fireEvent.pointerDown(screen.getByText('Settings'));
    expect(menu.open).toBe(true);
    fireEvent.pointerDown(document.body);
    expect(menu.open).toBe(false);
  });

  const opened = () => {
    const menu = accountButton().parentElement as HTMLDetailsElement;
    menu.open = true;
    return menu;
  };

  it('names the person', () => {
    renderInTheme(frame(LEARNER));
    expect(within(opened()).getByText('Li Wei')).toBeTruthy();
  });

  it('closes when another page opens', () => {
    const { rerender } = renderInTheme(frame(LEARNER));
    const menu = opened();
    navigation.pathname = '/courses';
    rerender(frame(LEARNER, null, 'Two'));
    expect(menu.open).toBe(false);
  });

  it('closes when the keyboard moves on to something else, and not within it', () => {
    renderInTheme(frame(LEARNER));
    const menu = opened();
    const summary = accountButton();
    fireEvent.blur(summary, { relatedTarget: screen.getByText('Settings') });
    expect(menu.open).toBe(true);
    fireEvent.blur(summary, { relatedTarget: screen.getByRole('link', { name: 'Courses' }) });
    expect(menu.open).toBe(false);
  });

  it('keeps the focus when the chosen page is the one already open', () => {
    navigation.pathname = '/settings';
    renderInTheme(frame(LEARNER));
    opened();
    const link = screen.getByText('Settings');
    link.focus();
    fireEvent.click(link);
    expect(document.activeElement).toBe(accountButton());
  });
});
