import { describe, expect, it } from 'vitest';
import { CompanySignIn, CompanySlug } from '../index.js';

describe('a company address', () => {
  it.each(['123', 'a-1', '7-north-42', 'admin-school', 'a'.repeat(40)])(
    'keeps %s as written',
    (slug) => {
      expect(CompanySlug.parse(slug)).toBe(slug);
    },
  );

  it.each([
    '',
    'ab',
    'a'.repeat(41),
    '-abc',
    'abc-',
    'a--b',
    'Avenue',
    'café',
    'a_b',
    'a.b',
    'a/b',
    'a%2fb',
    'abc ',
    ' abc',
    'abc\n',
    123,
  ])('refuses %j without trying to correct it', (slug) => {
    expect(CompanySlug.safeParse(slug).success).toBe(false);
  });

  it.each([
    'admin',
    'learner',
    'coach',
    'courses',
    'auth',
    'health',
    'invite',
    'api',
    'companies',
    'media',
    'ready',
    'scim',
    'mcp',
    'lti',
    'help',
    'support',
    'status',
    'www',
    'app',
    'login',
    'sign-in',
    'sign-up',
    'start',
    'about',
    'terms',
    'privacy',
    'security',
    'billing',
    'assets',
    'static',
    'public',
  ])('keeps /%s for the site', (slug) => {
    expect(CompanySlug.safeParse(slug).success).toBe(false);
  });
});

describe('what the company sign-in page can show', () => {
  const name = 'Learning';
  const version = '999b6a2c-7df1-47de-9df0-71b58d48ad11';
  const look = { mainColor: '#10515a', accentColor: '#C2410C' };

  it('allows the standard colors and no logo', () => {
    const plain = { name, look: null, logo: null };
    expect(CompanySignIn.parse(plain)).toEqual(plain);
  });

  it('keeps only the name, colors and logo version', () => {
    const source = { name, look, logo: { version, data: 'UklGRg==' }, background: { version } };
    expect(CompanySignIn.parse({ ...source, organisationId: 'private' })).toEqual({
      name,
      look: { mainColor: '#10515A', accentColor: '#C2410C' },
      logo: { version },
    });
  });

  it.each([
    { name: null },
    { look: undefined },
    { logo: undefined },
    { look: { ...look, accentColor: 'red' } },
    { logo: { version: 'old' } },
  ])('rejects invalid sign-in details %j', (changes) => {
    expect(CompanySignIn.safeParse({ name, look, logo: null, ...changes }).success).toBe(false);
  });
});
