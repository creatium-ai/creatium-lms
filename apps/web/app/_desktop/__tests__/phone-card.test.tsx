import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MakerProvider } from '@open-lms/maker-ui';
import { Download, NotConfigured } from '../Download';
import type { Device } from '../device';
import { PhoneCard } from '../PhoneCard';
import { address, company, files, link } from './display';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const code = <PhoneCard address={address} />;
const drawn = () => screen.queryByRole('img', { name: /^Code that opens / });

function open(initial: Device) {
  const props = { company, files, address, link, initial, code, admin: false, visible: true };
  render(
    <MakerProvider>
      <Download {...props}>Preview</Download>
    </MakerProvider>,
  );
}

it('is on the download page of a computer, and not on a phone', () => {
  open('windows');
  expect(drawn()).not.toBeNull();
  cleanup();
  open('phone');
  expect(drawn()).toBeNull();
});

it('is there for an admin before a desktop download is', () => {
  render(<NotConfigured>{code}</NotConfigured>);
  expect(drawn()).not.toBeNull();
});

it('is not on a tablet that says it is a Mac', async () => {
  vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Macintosh)', maxTouchPoints: 5 });
  render(<NotConfigured>{code}</NotConfigured>);
  await waitFor(() => expect(drawn()).toBeNull());
});
