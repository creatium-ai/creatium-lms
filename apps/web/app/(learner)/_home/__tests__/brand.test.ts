import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { brandOf, installIcon, tabTitle } from '../brand';

const LOGO = 'https://example.org/logo.svg';
const install = (settings: Record<string, string>) =>
  Object.entries(settings).forEach(([name, value]) => vi.stubEnv(name, value));

beforeEach(() => {
  install({ LMS_NAME: '', LMS_LOGO: '', LMS_LOGO_ON_LIGHT: '', COMPANY_ADDRESSES: '' });
});
afterEach(() => {
  vi.unstubAllEnvs();
});

it('is the product until the install or its company has a name', () => {
  expect(brandOf('light')).toMatchObject({ logo: 'Your LMS', isDefault: true });
  expect(tabTitle('Home')).toBe('Home · Your LMS');
});

it('is the company where the install has no name', () => {
  const maple = { logo: 'Maple Works', picture: null, owner: 'Maple Works' };
  expect(brandOf('light', 'Maple Works')).toEqual(maple);
  expect(tabTitle('Home', 'Maple Works')).toBe('Home · Maple Works');
});

it('stays what the install was named, with its logo, where there is one company', () => {
  install({ LMS_NAME: 'Acme', LMS_LOGO: LOGO });
  expect(brandOf('light', 'Acme Inc.')).toEqual({ logo: 'Acme', picture: LOGO, owner: 'Acme' });
  expect(tabTitle('Home', 'Acme Inc.')).toBe('Home · Acme');
});

it('is the company, without the logo of the site, on a site for many companies', () => {
  install({ LMS_NAME: 'Acme', LMS_LOGO: LOGO, COMPANY_ADDRESSES: 'true' });
  const maple = { logo: 'Maple Works', picture: null, owner: 'Maple Works' };
  expect(brandOf('light', 'Maple Works')).toEqual(maple);
  expect(tabTitle('Home', 'Maple Works')).toBe('Home · Maple Works');
  // Nobody is known yet, or their company has no name.
  expect(brandOf('light')).toEqual({ logo: 'Acme', picture: LOGO, owner: 'Acme' });
  expect(tabTitle('Home')).toBe('Home · Acme');
});

it.each([
  ['/my.png', '/my.png'],
  [LOGO, LOGO],
  ['//other.org/a', null],
  ['javascript:alert(1)', null],
  ['http://other.org/icon', null],
  ['/\\other.org/a', null],
  ['', null],
])('checks the installation icon like a logo (%s)', (address, expected) => {
  install({ LMS_ICON: address, LMS_LOGO: address });
  expect(installIcon()).toBe(expected);
  expect(brandOf().picture).toBe(expected);
});
