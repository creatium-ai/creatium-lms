import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MakerProvider } from '@open-lms/maker-ui';
import { loadBrand } from '../../_api/brand';
import { desktopPage } from '../Page';
import { release } from '../release';
import styles from '../desktop.module.css';
import { sendDesktopLink } from '../send';
import { Download, NotConfigured } from '../Download';
import { classify, device } from '../device';
import { changeVisibility } from '../save';

vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('../../_api/brand', () => ({ loadBrand: vi.fn() }));
vi.mock('../company', () => ({ desktopHome: async () => null }));
vi.mock('../release', () => ({ release: vi.fn() }));
vi.mock('../send', () => ({ sendDesktopLink: vi.fn() }));
vi.mock('../save', () => ({ changeVisibility: vi.fn() }));
vi.mock(import('../device'), async (original) => ({
  ...(await original()),
  device: vi.fn(),
}));
const file = (name: string) => ({ name, sha256: 'a'.repeat(64), bytes: 120000000 });
const base = 'https://example.org/files/';
const files = {
  base,
  version: '1.0.0',
  windows: file('Setup.exe'),
  apple: file('Apple.dmg'),
  intel: file('Intel.dmg'),
};
const company = { id: 'school', name: 'Example School', icon: '/learner-api/me/icon?v=1' };
const address = 'https://learn.example.org/team';
const link = 'https://learn.example.org/settings/desktop?address=team';
const open = (admin = false) =>
  render(
    <MakerProvider>
      <Download
        company={company}
        files={files}
        address={address}
        link={link}
        admin={admin}
        visible={false}
      >
        Preview
      </Download>
    </MakerProvider>,
  );
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const brand = {
  name: null,
  look: null,
  theme: null,
  logo: null,
  icon: null,
  signIn: null,
  background: null,
  adminHome: null,
};

it('offers a retry while the learner brand is unread', async () => {
  vi.mocked(release).mockReturnValue(files);
  vi.mocked(loadBrand).mockResolvedValue({ ...brand, isUnread: true });
  render(await desktopPage(false, company.id));
  expect(screen.getByRole('alert').textContent).toContain('Refresh to try again.');
});

it.each([company.name, null])('shows a decorative lesson preview for %s', async (name) => {
  vi.mocked(device).mockResolvedValue('windows');
  vi.mocked(release).mockReturnValue(files);
  vi.mocked(loadBrand).mockResolvedValue({ ...brand, name, desktopApp: true });
  render(<MakerProvider>{await desktopPage(false, company.id)}</MakerProvider>);
  await screen.findByRole('link', { name: 'Download for Windows' });
  const preview = screen
    .getByText('Today and next')
    .closest<HTMLElement>('[aria-hidden="true"][inert]')!;
  expect(preview).toBeTruthy();
  expect(preview.querySelector('img, a, button, input, [tabindex]')).toBeNull();
  const sample = within(preview);
  for (const label of [
    'Overdue',
    'Today',
    'Tomorrow',
    'Code of conduct',
    'Lifting safely',
    'Fire safety basics',
  ]) {
    expect(sample.getByText(label)).toBeTruthy();
  }
  if (name) {
    expect(sample.getByText(name)).toBeTruthy();
  } else {
    expect(preview.textContent).toMatch(/^Today and nextOverdue/);
  }
});

it('groups the version and desktop links evenly', async () => {
  vi.mocked(device).mockResolvedValue('windows');
  open();
  await screen.findByRole('link', { name: 'Download for Windows' });
  const css = readFileSync(join(__dirname, '../desktop.module.css'), 'utf8');
  const sheet = document.createElement('style');
  sheet.textContent = css.replace(/\.([a-zA-Z]+)\b/g, (_, key) => '.' + styles[key]);
  document.head.append(sheet);
  try {
    const version = screen.getByText(/^Version/);
    const others = screen.getByText('Also for');
    const setup = screen.getByText('Open the app');
    expect(others.previousElementSibling).toBe(version);
    expect(others.nextElementSibling).toBe(setup);
    expect(getComputedStyle(others).marginTop).not.toBe('auto');
    expect(parseFloat(getComputedStyle(others).paddingTop) || 0).toBe(0);
    expect(getComputedStyle(setup).fontSize).toBe(getComputedStyle(others).fontSize);
    expect(getComputedStyle(setup).textDecoration).toBe('underline');
  } finally {
    sheet.remove();
  }
});

it('recognizes both chips when available and keeps tablets off desktop downloads', () => {
  expect(classify('Macintosh', 0, 'arm')).toBe('apple');
  expect(classify('Macintosh', 0, 'x86')).toBe('intel');
  expect(classify('Macintosh', 5)).toBe('phone');
  expect(classify('Android', 0)).toBe('phone');
  expect(classify('Linux', 0)).toBe('other');
});

it.each(['windows', 'apple', 'intel'] as const)(
  'offers the %s file first and both alternatives',
  async (platform) => {
    vi.mocked(device).mockResolvedValue(platform);
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    open();
    const primary = await screen.findByRole('link', { name: /Download for/ });
    expect(primary.getAttribute('href')).toBe(
      '/learner-api/desktop/' + platform + '?company=school',
    );
    expect(screen.getAllByRole('link')).toHaveLength(5);
    const setup = screen.getByRole('link', { name: 'Open the app' });
    expect(setup.getAttribute('href')).toBe('yourlms://setup?site=' + encodeURIComponent(address));
    const heading = screen.getByRole('heading', { name: 'Example School for desktop' });
    const icon = heading.querySelector('img')!;
    expect(icon.src).toBe(new URL(company.icon, document.baseURI).href);
    fireEvent.error(icon);
    expect(heading.querySelector('svg')).toBeTruthy();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getAllByText('a'.repeat(64))).toHaveLength(3);
    fireEvent.click(screen.getByText('Copy'));
    await screen.findByRole('button', { name: 'Copied' });
    expect(writeText).toHaveBeenCalledWith(address);
  },
);

it('gives phones a link and keeps a failed admin choice unchanged', async () => {
  vi.mocked(device).mockResolvedValue('phone');
  vi.mocked(changeVisibility).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  open(true);
  await screen.findByText('Open this page on your computer');
  expect(screen.queryByRole('link', { name: /Download/ })).toBeNull();
  expect(screen.queryByText('Open the app')).toBeNull();
  expect(screen.getByText('Copy link')).toBeTruthy();
  const toggle = screen.getByRole('switch');
  fireEvent.click(toggle);
  await screen.findByRole('alert');
  expect(toggle.getAttribute('aria-checked')).toBe('false');
  fireEvent.click(toggle);
  await screen.findByRole('switch', { checked: true });
  expect(changeVisibility).toHaveBeenCalledWith(true);
});

it('shows the server choice immediately and refines a Mac choice after hydration', async () => {
  vi.mocked(device).mockResolvedValue('intel');
  const props = { company, files, address, link, admin: false, visible: false };
  render(
    <MakerProvider>
      <Download {...props} initial="apple">
        Preview
      </Download>
    </MakerProvider>,
  );
  const button = screen.getByRole('link', { name: 'Download for Mac' });
  expect(button.getAttribute('href')).toBe('/learner-api/desktop/apple?company=school');
  await screen.findByText('Mac with Apple chip');
  expect(button.getAttribute('href')).toBe('/learner-api/desktop/intel?company=school');
});

it.each(['sent', 'limited', 'failed'] as const)(
  'handles %s phone mail with a single server-selected recipient',
  async (result) => {
    vi.mocked(device).mockResolvedValue('phone');
    vi.mocked(sendDesktopLink).mockResolvedValue(result);
    render(
      <MakerProvider>
        <Download
          company={company}
          files={files}
          admin={false}
          visible
          address={address}
          link={link}
          canEmail
          initial="phone"
        >
          Preview
        </Download>
      </MakerProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Send me the link' }));
    if (result === 'sent') {
      await screen.findByText('Check your email for the link.');
    } else {
      await screen.findByRole('button', { name: 'Copy link' });
      expect(screen.getByRole('alert')).toBeTruthy();
    }
    expect(sendDesktopLink).toHaveBeenCalledWith(false);
    expect(sendDesktopLink).toHaveBeenCalledTimes(1);
  },
);

it('keeps the setup state free of any release, visibility or email controls', () => {
  render(
    <MakerProvider>
      <NotConfigured />
    </MakerProvider>,
  );
  expect(screen.getByText('No desktop download is available right now.')).toBeTruthy();
  expect(screen.queryByRole('switch')).toBeNull();
  expect(screen.queryByRole('button')).toBeNull();
});

it('offers the guarded Windows file only to admins and never offers to share it', () => {
  vi.mocked(device).mockResolvedValue('windows');
  const test = { test: true as const, name: 'Sample LMS', bytes: 12345678, version: '0.1.0' };
  const props = { company, files: test, address, link, visible: true };
  const page = render(
    <MakerProvider>
      <Download {...props} admin initial="windows">
        Preview
      </Download>
    </MakerProvider>,
  );
  expect(screen.getByText('Test version')).toBeTruthy();
  expect(screen.queryByRole('switch')).toBeNull();
  expect(screen.getByRole('link', { name: 'Download for Windows' }).getAttribute('href')).toBe(
    '/admin/settings/general/desktop/test?company=school',
  );
  page.rerender(
    <MakerProvider>
      <Download {...props} admin={false} initial="windows">
        Preview
      </Download>
    </MakerProvider>,
  );
  expect(screen.queryByText('Test version')).toBeNull();
  expect(screen.queryByRole('link')).toBeNull();
});
