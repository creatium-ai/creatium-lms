import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { classify, device } from '../device';
import { Files } from '../Files';
import s from '../desktop.module.css';

const agent = 'Macintosh; Intel Mac OS X';
const file = { name: 'file', bytes: 123, sha256: 'a'.repeat(64) };
const files = { version: '1.0.0', windows: file, apple: file, intel: file };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each([undefined, '', 'unknown'])('offers both Mac chips equally for hint %s', (hint) => {
  const platform = classify(agent, 0, hint);
  if (platform === 'phone' || platform === 'app') {
    throw new Error('Expected a desktop');
  }
  render(<Files platform={platform} files={files} company="team" />);
  const apple = screen.getByRole('link', { name: /Apple chip/ });
  const intel = screen.getByRole('link', { name: /Intel chip/ });
  expect(apple.parentElement).toBe(intel.parentElement);
  expect(apple.className).toBe(s.primary);
  expect(intel.className).toBe(apple.className);
  expect(apple.getAttribute('href')).toBe('/learner-api/desktop/apple?company=team');
  expect(intel.getAttribute('href')).toBe('/learner-api/desktop/intel?company=team');
  expect(screen.getByRole('link', { name: 'Windows' }).className).not.toBe(apple.className);
  expect(screen.getAllByRole('link')).toHaveLength(3);
});

it('does not infer a chip from the user agent when hints are blocked', async () => {
  vi.stubGlobal('navigator', {
    userAgent: agent,
    maxTouchPoints: 0,
    userAgentData: { getHighEntropyValues: vi.fn().mockRejectedValue(new Error('blocked')) },
  });
  expect(await device()).toBe('mac');
});
