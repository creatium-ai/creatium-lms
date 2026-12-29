import { describe, expect, it } from 'vitest';
import { Brand, BrandLook, LearnerThemeChoice, PICTURE_MAX_BYTES, PictureBody } from '../brand.js';

const body = (over: object = {}) => ({ contentType: 'image/webp', data: 'UklGRg==', ...over });
const accepts = (value: unknown) => PictureBody.safeParse(value).success;

describe('a picture an admin sends', () => {
  it.each(['image/webp', 'image/jpeg', 'image/png'])('may be %s', (contentType) => {
    expect(accepts(body({ contentType }))).toBe(true);
  });

  it('is never an SVG, which can carry scripts', () => {
    expect(accepts(body({ contentType: 'image/svg+xml' }))).toBe(false);
  });

  it('is base64, not empty, and nothing else comes with it', () => {
    expect(accepts(body({ data: '<not base64>' }))).toBe(false);
    expect(accepts(body({ data: '' }))).toBe(false);
    expect(accepts(body({ url: 'https://example.org/a.png' }))).toBe(false);
  });

  it('may be as large as the limit, and no larger', () => {
    const encoded = (bytes: number) => Buffer.alloc(bytes).toString('base64');
    expect(accepts(body({ data: encoded(PICTURE_MAX_BYTES) }))).toBe(true);
    expect(accepts(body({ data: encoded(PICTURE_MAX_BYTES + 3) }))).toBe(false);
  });
});

describe('the look an admin chooses', () => {
  const look = { mainColor: '#7a1f2b', accentColor: '#C2410C' };

  it('keeps colors in one spelling', () => {
    expect(BrandLook.parse(look).mainColor).toBe('#7A1F2B');
  });

  it.each(['red', '#FFF', '#10515A;}', 'url(https://example.org)', '#10515G'])(
    'refuses %s as a color',
    (mainColor) => {
      expect(BrandLook.safeParse({ ...look, mainColor }).success).toBe(false);
    },
  );

  it('is two colors and nothing else', () => {
    expect(BrandLook.safeParse({ mainColor: look.mainColor }).success).toBe(false);
    expect(BrandLook.safeParse({ ...look, theme: 'neon' }).success).toBe(false);
  });
});

describe('the learner theme', () => {
  const brand = {
    name: null,
    look: null,
    logo: null,
    background: null,
    signIn: null,
    icon: null,
    adminHome: null,
  };

  it('is one that is known, or none', () => {
    const chosen = (theme: unknown) => LearnerThemeChoice.safeParse({ theme }).success;
    expect(['atlas', 'paper', 'studio', null].map(chosen)).toEqual([true, true, true, true]);
    expect(['neon', '', undefined].map(chosen)).toEqual([false, false, false]);
  });

  it('counts as none when it is not known, and the rest of the brand still reads', () => {
    expect(Brand.parse({ ...brand, theme: 'studio' }).theme).toBe('studio');
    expect(Brand.parse({ ...brand, theme: 'gone' })).toEqual({ ...brand, theme: null });
    expect(Brand.parse(brand).theme).toBeNull();
  });
});
