import { useTheme } from '@mui/material/styles';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import type { EntryBrand } from '../BrandName';
import { EntryPage } from '../EntryPage';

const BRAND: EntryBrand = { name: 'Your LMS', picture: null };

const Probe = () => <output>{useTheme().palette.primary.main}</output>;

function mainColor(brand: EntryBrand): string | null {
  renderInTheme(
    <EntryPage brand={brand} label="Sign in">
      <Probe />
    </EntryPage>,
  );
  const color = screen.getByRole('status').textContent;
  cleanup();
  return color;
}

afterEach(cleanup);

it("wears the organisation's own colors, and the usual ones without any", () => {
  const usual = mainColor(BRAND);
  expect(mainColor({ ...BRAND, look: null })).toBe(usual);
  expect(mainColor({ ...BRAND, look: { mainColor: '#7A1F5C', accentColor: '#F2B134' } })).toBe(
    // The shade buttons take from it.
    '#691B4F',
  );
  expect(usual).not.toBe('#691B4F');
});
