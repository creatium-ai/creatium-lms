import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { classify, device } from '../device';
import { Files } from '../Files';
import s from '../desktop.module.css';

const agent = 'Macintosh; Intel Mac OS X';
const file = { name: 'file', bytes: 123, sha256: 'a'.repeat(64) };
const files = {
  version: '1.0.0',
  windows: file,
  apple: { ...file, sha256: 'b'.repeat(64) },
  intel: { ...file, sha256: 'c'.repeat(64) },
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each([undefined, '', 'unknown'])('offers both Mac chips equally for hint %s', (hint) => {
  const platform = classify(agent, 0, hint);
  if (platform === 'phone' || platform === 'app') {
    throw new Error('Expected a desktop');
  }
  render(<Files platform={platform} files={files} company="team" admin />);
  const apple = screen.getByRole('link', { name: /Apple chip/ });
  const intel = screen.getByRole('link', { name: /Intel chip/ });
  expect(apple.parentElement).toBe(intel.parentElement);
  expect(apple.className).toBe(s.primary);
  expect(intel.className).toBe(apple.className);
  const windows = screen.getByRole('link', { name: 'Windows' });
  expect(windows.className).not.toBe(apple.className);
  const links = { apple, intel, windows };
  for (const platform of ['apple', 'intel', 'windows'] as const) {
    expect(links[platform].getAttribute('href')).toBe(
      `/learner-api/desktop/${platform}?company=team&sha256=${files[platform].sha256}&from=admin`,
    );
  }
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
