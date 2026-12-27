import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Download } from '../Download';
import { classify, device } from '../device';
import { changeVisibility } from '../save';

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
const address = 'https://learn.example.org/team';
const link = 'https://learn.example.org/settings/desktop?address=team';
const open = (admin = false) =>
  render(
    <Download files={files} address={address} link={link} admin={admin} visible={false}>
      Preview
    </Download>,
  );
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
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
    expect(primary.getAttribute('href')).toBe(base + files[platform].name);
    expect(screen.getAllByRole('link')).toHaveLength(4);
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getAllByText('a'.repeat(64))).toHaveLength(3);
    fireEvent.click(screen.getByText('Copy'));
    await screen.findByText('Copied');
    expect(writeText).toHaveBeenCalledWith(address);
  },
);

it('gives phones a link and keeps a failed admin choice unchanged', async () => {
  vi.mocked(device).mockResolvedValue('phone');
  vi.mocked(changeVisibility).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  open(true);
  await screen.findByText('Open this page on your computer');
  expect(screen.queryByRole('link', { name: /Download/ })).toBeNull();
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
  const props = { files, address, link, admin: false, visible: false };
  render(
    <Download {...props} initial="apple">
      Preview
    </Download>,
  );
  const button = screen.getByRole('link', { name: 'Download for Mac' });
  expect(button.getAttribute('href')).toBe(base + files.apple.name);
  await screen.findByText('Mac with Apple chip');
  expect(button.getAttribute('href')).toBe(base + files.intel.name);
});
