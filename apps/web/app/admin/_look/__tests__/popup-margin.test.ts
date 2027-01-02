import { createMakerTheme } from '@open-lms/maker-ui';
import { expect, it } from 'vitest';
import { ADMIN_LOOK } from '..';

const theme = createMakerTheme(ADMIN_LOOK as object);

it('leaves the margin of a window with lines between its parts to the window itself', () => {
  const styles = Object.keys(theme.maker.skin?.dialog?.(theme, {}) ?? {});
  // A rule here comes after the window's own for a phone on its side, and would take its margin.
  expect(styles.filter((name) => name.includes('data-dividers'))).toEqual([]);
});
