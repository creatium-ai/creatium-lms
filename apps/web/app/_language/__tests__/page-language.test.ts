import type { MyLanguage } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { request, resetRequest } from '../../../test/next-headers';
import { loadMyLanguage } from '../../_api/my-language';
import { hasLanguages, offeredLanguages, pageLanguage, pageTexts } from '../page-language';

vi.mock('next/headers', async () => (await import('../../../test/next-headers')).headersMock);
vi.mock('../../_api/my-language', () => ({ loadMyLanguage: vi.fn() }));

const signedIn = (mine: MyLanguage) =>
  vi.mocked(loadMyLanguage).mockResolvedValue({ ok: true, data: mine });
const signedOut = () =>
  vi.mocked(loadMyLanguage).mockResolvedValue({
    ok: false,
    failure: { code: 'unauthenticated', status: 401, requestId: null },
  });

beforeEach(() => {
  resetRequest();
  vi.resetAllMocks();
  vi.stubEnv('LMS_LANGUAGES', 'en,es');
});
afterEach(() => vi.unstubAllEnvs());

describe('the languages of the install', () => {
  it.each([
    ['', ['en']],
    ['en', ['en']],
    ['es', ['en', 'es']],
    [' en , es ', ['en', 'es']],
    ['fr,EN', ['en']],
  ])('reads %j', (given, offered) => {
    vi.stubEnv('LMS_LANGUAGES', given);
    expect(offeredLanguages()).toEqual(offered);
    expect(hasLanguages()).toBe(offered.length > 1);
  });

  it('asks nothing and looks at no cookie with one language', async () => {
    vi.stubEnv('LMS_LANGUAGES', '');
    request.cookies = { lms_language: 'es' };
    expect(await pageLanguage('es')).toEqual({ language: 'en', isTheirs: false });
    expect(loadMyLanguage).not.toHaveBeenCalled();
  });
});

describe('the language of a page', () => {
  it.each([
    [{ own: 'es', company: 'en' }, 'es'],
    [{ own: 'en', company: 'es' }, 'en'],
    [{ own: null, company: 'es' }, 'es'],
    [{ own: null, company: null }, 'en'],
  ] as const)('is for %j: %s', async (mine, language) => {
    signedIn(mine);
    request.cookies = { lms_language: language === 'en' ? 'es' : 'en' };
    expect(await pageLanguage()).toEqual({ language, isTheirs: true });
  });

  it('is signed out the one the browser kept, then that of the company, then English', async () => {
    signedOut();
    expect(await pageLanguage()).toEqual({ language: 'en', isTheirs: false });
    expect((await pageLanguage('es')).language).toBe('es');
    request.cookies = { lms_language: 'en' };
    expect((await pageLanguage('es')).language).toBe('en');
    request.cookies = { lms_language: 'xx' };
    expect((await pageLanguage('es')).language).toBe('es');
  });

  it('gives the texts of an area in it', async () => {
    signedIn({ own: 'es', company: null });
    expect(await pageTexts({ en: 'Language', es: 'Idioma' })).toBe('Idioma');
  });
});
