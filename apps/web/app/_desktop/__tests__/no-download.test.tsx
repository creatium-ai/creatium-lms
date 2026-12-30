import { MakerProvider } from '@open-lms/maker-ui';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { desktopPage } from '../Page';

const agent = vi.hoisted(() => ({ value: '' }));

vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'user-agent': agent.value }),
}));
vi.mock('../../_api/brand', () => ({ loadBrand: vi.fn() }));
vi.mock('../../_api/company', () => ({ companyAddresses: () => false }));
vi.mock('../company', () => ({ desktopHome: async () => 'https://learn.example.org/acme' }));
vi.mock('../mail', () => ({ canEmailLink: vi.fn() }));
vi.mock('../release', () => ({ release: () => null }));
vi.mock('../staging', () => ({ testApp: () => null }));

afterEach(cleanup);

it.each([
  ['a computer', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', true],
  ['a phone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', false],
])('without a desktop download, on %s', async (_name, userAgent, hasCode) => {
  agent.value = userAgent;
  render(<MakerProvider>{await desktopPage(true, 'acme')}</MakerProvider>);
  expect(
    screen.queryByRole('img', { name: 'Code that opens learn.example.org/acme/learner' }) !== null,
  ).toBe(hasCode);
});
