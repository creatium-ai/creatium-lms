import { Avatar, contrastRatio } from '@open-lms/maker-ui';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { MakerColors as Paper } from '../paper/maker-colors';
import { MakerColors as Room } from '../studio/maker-colors';

afterEach(cleanup);

/** What a company did not change is the second value of a variable. */
function hex(color: string): `#${string}` {
  const written = /#[\da-f]{6}/i.exec(color)?.[0].slice(1);
  const parts = (color.match(/\d+/g) ?? []).slice(0, 3).map(Number);
  return `#${written ?? parts.map((part) => part.toString(16).padStart(2, '0')).join('')}`;
}

// Atlas has the frame of Paper.
it.each([
  ['Paper', Paper],
  ['Room', Room],
] as const)('shows initials that can be read in %s', (_name, Colors) => {
  render(
    <Colors>
      <Avatar name="Ana Ruiz" />
    </Colors>,
  );
  const { color, backgroundColor } = getComputedStyle(screen.getByText('AR'));
  expect(contrastRatio(hex(color), hex(backgroundColor))).toBeGreaterThanOrEqual(4.5);
});
