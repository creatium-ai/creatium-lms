import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { AdminShell } from '../AdminShell';
import type { ConnectWay, ShellData, ShellEntry } from '../shell-model';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);

vi.mock('../../_search/actions', () => ({ searchAction: vi.fn() }));
vi.mock('../logo-mark.svg', () => ({ default: { src: '/logo-mark.svg' } }));
vi.mock('../maker-ground.webp', () => ({ default: { src: '/maker-ground.webp' } }));

const entry = (key: string, label: string, path: string): ShellEntry => ({
  key,
  label,
  path,
  icon: 'home',
  summary: `${label} summary`,
});

const HOME = entry('overview', 'Home', '/admin');
const PEOPLE = entry('people', 'People', '/admin/people');
const COURSES = entry('courses', 'Courses', '/admin/courses');
const CONNECTORS = entry('connectors', 'Connectors', '/admin/settings/connectors');
const AUDIT = entry('audit', 'Audit log', '/admin/settings/audit-log');
const SETTINGS: ShellEntry = {
  ...entry('settings', 'Settings', '/admin/settings'),
  pages: [CONNECTORS, AUDIT],
};

const MANAGER: ShellData = {
  person: { name: 'Daniel Okafor', email: 'daniel.okafor@example.org', roles: ['Manager'] },
  groups: [{ key: 'administration', label: 'Administration', entries: [HOME, PEOPLE] }],
  signOutPath: null,
  initialLayout: 'rail',
};

const IT_ADMIN: ShellData = {
  person: { name: 'Asha Rao', email: 'asha.rao@example.org', roles: ['IT admin', 'Creator'] },
  groups: [
    {
      key: 'administration',
      label: 'Administration',
      entries: [HOME, PEOPLE, COURSES, SETTINGS],
    },
  ],
  signOutPath: null,
  initialLayout: 'rail',
};

function renderShell(data: ShellData, pathname = '/admin') {
  navigation.pathname = pathname;
  return renderInTheme(
    <AdminShell data={data}>
      <h1>Page</h1>
    </AdminShell>,
  );
}

const menu = () => screen.getByRole('navigation', { name: 'Admin' });
const linkNames = () =>
  within(menu())
    .getAllByRole('link')
    .map((link) => link.textContent);

async function openAccountMenu(name: RegExp) {
  await userEvent.click(screen.getByRole('button', { name }));
  return screen.getByRole('menu');
}

function clearCookies(): void {
  for (const cookie of document.cookie.split('; ').filter(Boolean)) {
    document.cookie = `${cookie.split('=')[0]}=; path=/admin; max-age=0`;
  }
}

beforeEach(() => {
  resetNavigation();
  window.history.replaceState(null, '', '/admin');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearCookies();
});

describe('the menu', () => {
  it('lists exactly the entries it was given', () => {
    renderShell(MANAGER);
    expect(linkNames()).toEqual(['Home', 'People']);
  });

  it('links each entry to its page', () => {
    renderShell(MANAGER);
    const link = within(menu()).getByRole('link', { name: 'People' });
    expect(link.getAttribute('href')).toBe('/admin/people');
  });

  it('marks the open page as the current one', () => {
    renderShell(MANAGER, '/admin/people');
    const link = within(menu()).getByRole('link', { name: 'People' });
    expect(link.getAttribute('aria-current')).toBe('page');
  });

  it('marks only one entry as current', () => {
    renderShell(IT_ADMIN, '/admin/people');
    expect(menu().querySelectorAll('[aria-current="page"]').length).toBe(1);
  });

  it('marks Settings on each of its pages', () => {
    renderShell(IT_ADMIN, AUDIT.path);
    const current = menu().querySelectorAll('[aria-current="page"]');
    expect([...current].map((link) => link.textContent)).toEqual(['Settings']);
  });

  it('marks nothing on the own account, which opens from the picture', () => {
    renderShell(IT_ADMIN, '/admin/settings/account');
    expect(menu().querySelectorAll('[aria-current="page"]').length).toBe(0);
  });

  it('marks nothing on an address no entry owns', () => {
    renderShell(MANAGER, '/admin/roles');
    expect(menu().querySelectorAll('[aria-current="page"]').length).toBe(0);
  });
});

describe('the frame', () => {
  it('puts the page in the main landmark', () => {
    renderShell(MANAGER);
    expect(within(screen.getByRole('main')).getByRole('heading', { name: 'Page' })).toBeTruthy();
  });

  it('starts with a skip link to the content', () => {
    renderShell(MANAGER);
    const skip = screen.getByRole('link', { name: 'Skip to content' });
    expect(skip.getAttribute('href')).toBe(`#${screen.getByRole('main').id}`);
  });

  it('links the logo to the admin home', () => {
    renderShell(MANAGER);
    const brand = screen.getByRole('link', { name: 'Admin home' });
    expect(brand.getAttribute('href')).toBe('/admin');
    expect(brand.querySelector('img')?.getAttribute('src')).toBe('/logo-mark.svg');
  });

  it('draws the logo in its teal tile', () => {
    renderShell(MANAGER);
    const logo = screen.getByRole('link', { name: 'Admin home' }).querySelector('img');
    const tile = getComputedStyle(logo?.parentElement as HTMLElement);
    expect([tile.width, tile.height, tile.borderTopWidth]).toEqual(['40px', '40px', '1px']);
    expect(tile.backgroundColor).not.toBe('');
  });

  it('gives a logo of its own a light tile, and the book its teal one', () => {
    const tileOf = (view: ReactElement) => {
      const { unmount } = renderInTheme(view);
      const logo = screen.getByRole('link', { name: 'Admin home' }).querySelector('img');
      const { backgroundColor } = getComputedStyle(logo?.parentElement as HTMLElement);
      unmount();
      return backgroundColor;
    };
    const own = tileOf(
      <AdminShell data={MANAGER} logo="/own.png">
        page
      </AdminShell>,
    );
    expect(own).toBe('rgb(253, 251, 247)');
    expect(tileOf(<AdminShell data={MANAGER}>page</AdminShell>)).not.toBe(own);
  });

  it.each([
    ['a square logo beside a tab icon', [80, 80], '/icon.png', '/icon.png'],
    ['a square logo alone', [80, 80], null, '/own.png'],
    ['a wide logo beside a tab icon', [320, 40], '/icon.png', '/icon.png'],
    ['a wide logo alone', [320, 40], null, '/logo-mark.svg'],
    ['a logo without a size', [0, 0], null, '/own.png'],
  ] as const)('shows the right mark for %s', async (_case, [width, height], icon, shown) => {
    const decoded = vi.fn(() => Promise.resolve());
    vi.stubGlobal(
      'Image',
      class extends Image {
        override decode = decoded;
      },
    );
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(width);
    vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(height);
    renderInTheme(
      <AdminShell data={MANAGER} logo="/own.png" icon={icon}>
        page
      </AdminShell>,
    );
    const mark = () =>
      screen.getByRole('link', { name: 'Admin home' }).querySelector('img')?.getAttribute('src');
    // The icon is there at once. A logo alone stays until its size is known, so it never blinks.
    expect(mark()).toBe(icon ?? '/own.png');
    await vi.waitFor(() => expect(decoded).toHaveBeenCalled());
    await act(() => new Promise((done) => setTimeout(done)));
    expect(mark()).toBe(shown);
  });

  it('asks once more for an icon that does not load, then shows the standard mark', async () => {
    vi.stubGlobal(
      'Image',
      class extends Image {
        override decode = () => Promise.resolve();
      },
    );
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(320);
    vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(40);
    const shell = (icon: string) => (
      <AdminShell data={MANAGER} logo="/own.png" icon={icon}>
        page
      </AdminShell>
    );
    const { rerender } = renderInTheme(shell('/icon.png'));
    const mark = () =>
      screen.getByRole('link', { name: 'Admin home' }).querySelector('img') as HTMLImageElement;
    const first = mark();
    expect(first.getAttribute('src')).toBe('/icon.png');

    fireEvent.error(first);
    expect(mark().getAttribute('src')).toBe('/icon.png');
    expect(mark()).not.toBe(first);
    fireEvent.error(mark());
    await vi.waitFor(() => expect(mark().getAttribute('src')).toBe('/logo-mark.svg'));

    rerender(shell('/icon.png?v=2'));
    expect(mark().getAttribute('src')).toBe('/icon.png?v=2');
  });

  it('notices an icon that failed before the page could listen', async () => {
    const decode = vi.fn(() => Promise.reject(new Error('EncodingError')));
    Object.defineProperty(HTMLImageElement.prototype, 'decode', {
      configurable: true,
      value: decode,
    });
    try {
      renderInTheme(
        <AdminShell data={MANAGER} icon="/gone.png">
          page
        </AdminShell>,
      );
      const mark = () => screen.getByRole('link', { name: 'Admin home' }).querySelector('img');
      await vi.waitFor(() => expect(mark()?.getAttribute('src')).toBe('/logo-mark.svg'));
    } finally {
      Reflect.deleteProperty(HTMLImageElement.prototype, 'decode');
    }
  });

  it("fills the window with the company's own photo, once", () => {
    renderInTheme(
      <AdminShell data={MANAGER} background="/office.webp">
        <p>Page</p>
      </AdminShell>,
    );
    const shell = screen.getByRole('main').closest<HTMLElement>('[data-layout]');
    expect(shell?.getAttribute('data-picture')).toBe('own');
    expect(shell?.style.getPropertyValue('--maker-ground-image')).toBe('url("/office.webp")');
    expect(shell?.style.getPropertyValue('--maker-ground-size')).toBe('cover');
  });

  it('paints the sketch ground behind the page', () => {
    renderShell(MANAGER);
    const shell = screen.getByRole('main').closest<HTMLElement>('[data-layout]');
    expect(shell?.getAttribute('data-ground')).toBe('pattern');
    expect(shell?.style.getPropertyValue('--maker-ground-image')).toBe('url("/maker-ground.webp")');
  });

  it.each([
    [null, false],
    [{ mainColor: '#10515A', accentColor: '#D9A73E' }, false],
    [{ mainColor: '#203A80', accentColor: '#DBE0FF' }, true],
  ] as const)('paints its own ground for %o', (look, own) => {
    renderInTheme(
      <AdminShell data={MANAGER} look={look}>
        <h1>Page</h1>
      </AdminShell>,
    );
    const shell = screen.getByRole('main').closest<HTMLElement>('[data-layout]');
    expect(shell?.hasAttribute('data-company-look')).toBe(own);
    expect(shell?.style.getPropertyValue('--maker-ground-image')).toBe('url("/maker-ground.webp")');
  });

  it('leaves focus alone when the shell first appears', () => {
    renderShell(MANAGER);
    expect(document.activeElement).toBe(document.body);
  });

  it('moves focus to the content after going to another page', () => {
    const { rerender } = renderShell(MANAGER, '/admin');
    navigation.pathname = '/admin/people';
    rerender(
      <AdminShell data={MANAGER}>
        <h1>Page</h1>
      </AdminShell>,
    );
    expect(document.activeElement).toBe(screen.getByRole('main'));
  });

  it('remembers the layout it settled on for the next visit', () => {
    renderShell(MANAGER);
    expect(document.cookie).toContain('lms_shell_layout=rail');
  });
});

describe('on a phone', () => {
  beforeEach(() => {
    // Every "at most this wide or tall" holds: the smallest phone there is.
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('max-'),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['/admin', 'Home'],
    ['/admin/people/42', 'People'],
    [AUDIT.path, 'Settings'],
    ['/admin/settings/account', 'Your account'],
    ['/admin/connect', 'Claude and ChatGPT'],
    ['/admin/nothing-here', 'Admin'],
  ])('the bar on %s says "%s"', (pathname, name) => {
    renderShell(IT_ADMIN, pathname);
    expect(within(screen.getByRole('banner')).getByText(name)).toBeTruthy();
  });

  it('the open menu says who is signed in and lets them sign out', async () => {
    renderShell({ ...MANAGER, signOutPath: '/auth/sign-out' });
    await userEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    const drawer = within(screen.getByRole('dialog'));
    const account = drawer.getByRole('link', { name: /Daniel Okafor/ });
    expect(account.getAttribute('href')).toBe('/admin/settings/account');
    const form = drawer.getByRole('button', { name: 'Sign out' }).closest('form');
    expect([form?.getAttribute('action'), form?.method]).toEqual(['/auth/sign-out', 'post']);
  });

  it('the open menu has no sign-out while sign-out is not wired', async () => {
    renderShell(MANAGER);
    await userEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    const drawer = within(screen.getByRole('dialog'));
    expect(drawer.queryByRole('button', { name: 'Sign out' })).toBeNull();
  });
});

describe('the way to connect an assistant, in the account menu', () => {
  const NAME = 'Connect Claude or ChatGPT';
  const WAY: ConnectWay = { label: NAME, path: '/admin/connect' };
  const show = (connect?: Promise<ConnectWay | null>) => {
    navigation.pathname = '/admin';
    renderInTheme(
      <AdminShell data={{ ...MANAGER, signOutPath: '/auth/sign-out' }} connect={connect}>
        <h1>Page</h1>
      </AdminShell>,
    );
  };
  const items = async () => {
    const list = await openAccountMenu(/Daniel Okafor/);
    return within(list)
      .getAllByRole('menuitem')
      .map((item) => item.textContent);
  };
  const without = ['Your account', 'My learning', 'Sign out'];

  it('stands before signing out, and leads to its page', async () => {
    show(Promise.resolve(WAY));
    expect(await items()).toEqual(['Your account', 'My learning', NAME, 'Sign out']);
    const link = screen.getByRole('menuitem', { name: NAME });
    expect(link.getAttribute('href')).toBe('/admin/connect');
  });

  it.each([
    ['there is nothing to connect', Promise.resolve(null)],
    ['nobody asked', undefined],
  ])('is not there when %s', async (_why, connect) => {
    show(connect);
    expect(await items()).toEqual(without);
  });

  it('keeps nothing waiting: the page and the menu are there before the answer, the item after', async () => {
    let tell: (way: ConnectWay) => void = () => undefined;
    show(new Promise((resolve) => (tell = resolve)));
    expect(screen.getByRole('heading', { name: 'Page' })).toBeTruthy();
    expect(await items()).toEqual(without);
    await act(async () => tell(WAY));
    expect(screen.getByRole('menuitem', { name: NAME })).toBeTruthy();
  });
});

describe('the account menu', () => {
  it('names the signed-in person on its button', () => {
    renderShell(IT_ADMIN);
    expect(screen.getByRole('button', { name: /Asha Rao/ })).toBeTruthy();
  });

  it('shows the person and their roles', async () => {
    renderShell(IT_ADMIN);
    await openAccountMenu(/Asha Rao/);
    expect(screen.getByText('IT admin, Creator', { selector: 'small' })).toBeTruthy();
  });

  it('leads to their own account', async () => {
    renderShell(MANAGER);
    const list = await openAccountMenu(/Daniel Okafor/);
    const link = within(list).getByRole('menuitem', { name: 'Your account' });
    expect(link.getAttribute('href')).toBe('/admin/settings/account');
  });

  it('leads to the learner area', async () => {
    renderShell(MANAGER);
    const list = await openAccountMenu(/Daniel Okafor/);
    const link = within(list).getByRole('menuitem', { name: 'My learning' });
    expect(link.getAttribute('href')).toBe('/learner');
  });

  it('has no sign-out item while sign-out is not wired', async () => {
    renderShell(MANAGER);
    const list = await openAccountMenu(/Daniel Okafor/);
    expect(within(list).queryByRole('menuitem', { name: 'Sign out' })).toBeNull();
  });

  it('posts to the sign-out path once there is one', async () => {
    const submit = vi
      .spyOn(HTMLFormElement.prototype, 'requestSubmit')
      .mockImplementation(() => undefined);
    renderShell({ ...MANAGER, signOutPath: '/auth/sign-out' });
    const list = await openAccountMenu(/Daniel Okafor/);
    fireEvent.click(within(list).getByRole('menuitem', { name: 'Sign out' }));
    const form = submit.mock.contexts[0] as HTMLFormElement;
    expect([form.getAttribute('action'), form.method]).toEqual(['/auth/sign-out', 'post']);
    submit.mockRestore();
  });

  it('shows the email of a person whose roles this build does not know', async () => {
    renderShell({ ...MANAGER, person: { ...MANAGER.person, roles: [] } });
    await openAccountMenu(/Daniel Okafor/);
    expect(screen.getByText('daniel.okafor@example.org')).toBeTruthy();
  });
});
