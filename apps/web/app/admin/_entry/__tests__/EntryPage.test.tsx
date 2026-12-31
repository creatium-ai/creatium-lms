import { useTheme } from '@mui/material/styles';
import { Button } from '@open-lms/maker-ui';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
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

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('has the browser keep the look of a company for the next step, and asks for no other', () => {
  const send = vi.fn(() => Promise.reject(new TypeError('offline')));
  vi.stubGlobal('fetch', send);
  mainColor(BRAND);
  expect(send).not.toHaveBeenCalled();
  const lookAt = '/learner-api/companies/north-1/look';
  mainColor({ ...BRAND, lookAt });
  expect(send).toHaveBeenCalledExactlyOnceWith(lookAt, { credentials: 'omit', cache: 'reload' });
});

it('adjusts the shared sign-in photograph only for a custom look', () => {
  const look = { mainColor: '#7A1F5C', accentColor: '#F2B134' };
  const card = (brand: EntryBrand) => (
    <EntryPage brand={brand} label="Sign in">
      <Probe />
    </EntryPage>
  );
  const { rerender } = renderInTheme(card(BRAND));
  const tinted = () => screen.getByRole('main').hasAttribute('data-shared-entry');
  expect(tinted()).toBe(false);
  rerender(card({ ...BRAND, look }));
  expect(tinted()).toBe(true);
  rerender(card({ ...BRAND, look, photo: '/company.webp' }));
  expect(tinted()).toBe(false);
});

it("wears the organisation's own colors, and the usual ones without any", () => {
  const usual = mainColor(BRAND);
  expect(mainColor({ ...BRAND, look: null })).toBe(usual);
  expect(mainColor({ ...BRAND, look: { mainColor: '#7A1F5C', accentColor: '#F2B134' } })).toBe(
    // The shade buttons take from it.
    '#691B4F',
  );
  expect(usual).not.toBe('#691B4F');
});

it('draws the book beside the name, and only for whoever has no logo', () => {
  const cardOf = (brand: EntryBrand) => {
    const { container } = renderInTheme(
      <EntryPage brand={brand} label="Sign in">
        <p>Form</p>
      </EntryPage>,
    );
    const card = { books: container.querySelectorAll('svg').length, words: container.textContent };
    cleanup();
    return card;
  };
  const standard = cardOf(BRAND);
  expect(standard.books).toBe(1);
  expect(standard.words).toContain('Your LMS');
  expect(cardOf({ ...BRAND, picture: '/logo.png' }).books).toBe(0);
});

it('has white words on the main button only, so the other ways to sign in can be read', () => {
  renderInTheme(
    <EntryPage brand={BRAND} label="Sign in">
      <Button type="submit">Continue</Button>
      <Button type="submit" variant="secondary">
        Google
      </Button>
    </EntryPage>,
  );
  const colorOf = (name: string) => getComputedStyle(screen.getByRole('button', { name })).color;
  expect(colorOf('Continue')).toBe('rgb(253, 251, 247)');
  expect(colorOf('Google')).not.toBe(colorOf('Continue'));
});
