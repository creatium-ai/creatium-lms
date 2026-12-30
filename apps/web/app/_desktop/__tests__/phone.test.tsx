import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MakerProvider } from '@open-lms/maker-ui';
import { sendDesktopLink } from '../send';
import { Download } from '../Download';
import { device } from '../device';
import { changeVisibility } from '../save';
import { files, company, address, link } from './display';

vi.mock('../send', () => ({ sendDesktopLink: vi.fn() }));
vi.mock('../save', () => ({ changeVisibility: vi.fn() }));
vi.mock('../device', () => ({ device: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('gives phones a link and keeps a failed admin choice unchanged', async () => {
  vi.mocked(device).mockResolvedValue('phone');
  vi.mocked(changeVisibility).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const props = { company, files, address, link, admin: true, visible: false };
  render(
    <MakerProvider>
      <Download {...props}>Preview</Download>
    </MakerProvider>,
  );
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
