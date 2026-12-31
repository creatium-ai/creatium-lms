import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalDate } from '../app/(learner)/_courses/LocalDate';
import { Shell as Paper } from '../app/(learner)/_themes/paper/Shell';
import { Shell as Room } from '../app/(learner)/_themes/studio/Shell';
import { timeAgo } from '../app/admin/_ui/time-ago';
import { resetNavigation } from '../test/next-navigation';
import { renderInTheme } from '../test/render';

vi.mock('next/navigation', async () => (await import('../test/next-navigation')).navigationMock);

/** For 14 hours before midnight UTC and 11 after it, two readers are not in the same year. */
const EAST = 'Pacific/Kiritimati';
const WEST = 'Pacific/Pago_Pago';
const BEFORE = '2026-12-31T10:30:00.000Z';
const AFTER = '2027-01-01T05:00:00.000Z';
const NOVEMBER = '2026-11-02T10:00:00.000Z';

const BRAND = { logo: 'Example', picture: null, owner: 'Example School' };
const FRAMES = { Paper, Room };

beforeEach(() => {
  resetNavigation('/learner');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

function readAt(now: string, zone: string): void {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(now) });
  vi.stubEnv('TZ', zone);
}

describe.each([
  [BEFORE, '2026'],
  [AFTER, '2027'],
])('at %s', (now, year) => {
  // The server draws the page first, and the browser has to find the same words in it.
  it.each([WEST, 'UTC', EAST])(`every frame says ${year} in %s, as on the server`, (zone) => {
    readAt(now, zone);
    for (const Frame of Object.values(FRAMES)) {
      const page = renderInTheme(
        <Frame person={null} brand={BRAND} look={null} background={null} signOutPath={null}>
          <h1>One</h1>
        </Frame>,
      );
      expect(page.container.querySelector('footer')?.textContent).toBe(`© ${year} Example School`);
      cleanup();
    }
  });
});

it.each([
  [BEFORE, WEST, '1 Nov'],
  [BEFORE, 'UTC', '2 Nov'],
  [BEFORE, EAST, '3 Nov 2026'],
  [AFTER, WEST, '1 Nov'],
  [AFTER, 'UTC', '2 Nov 2026'],
  [AFTER, EAST, '3 Nov 2026'],
])('at %s a short date in %s is %s, by the year of the reader', (now, zone, words) => {
  readAt(now, zone);
  const { container } = render(<LocalDate iso={NOVEMBER} short dayFirst />);
  expect(container.textContent).toBe(words);
  expect(timeAgo(NOVEMBER, new Date())).toBe(words);
});
