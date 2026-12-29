import { MakerProvider } from '@open-lms/maker-ui';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { classify, device } from '../device';
import { Download } from '../Download';
import { files, company, address, link } from './display';

vi.mock('../send', () => ({ sendDesktopLink: vi.fn() }));
vi.mock('../save', () => ({ changeVisibility: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each(['Windows NT', 'Macintosh'])('offers the page link inside the app on %s', async (os) => {
  const userAgent = os + ' Chrome/140.0 Electron/38.0.0 Safari/537.36';
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { userAgent, clipboard: { writeText } });
  const initial = classify(userAgent, 0);
  expect(await device()).toBe('app');
  const admin = os === 'Windows NT';
  const page = admin ? link.replace('/settings/', '/admin/settings/general/') : link;
  const props = { company, address, link: page, initial, admin, visible: true };
  const test = { test: true as const, name: 'LMS', bytes: 1234, version: '0.1.0', build: 'abc' };
  render(
    <MakerProvider>
      <Download {...props} files={admin ? test : files}>
        Preview
      </Download>
    </MakerProvider>,
  );
  expect(screen.getByText("You're using the app")).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
  await screen.findByRole('button', { name: 'Copied' });
  expect(writeText).toHaveBeenCalledWith(page);
  expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
    admin ? '/admin/settings' : '/settings',
  ]);
  expect(screen.queryByText('Open the app')).toBeNull();
  expect(screen.queryByText('Details')).toBeNull();
});
