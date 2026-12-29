// @vitest-environment node
import type { WebsiteBrand } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { websiteChoice, websiteColors, websiteFile } from '../site-choice';

const empty: WebsiteBrand = {
  colors: { main: null, second: null, accent: null, page: null, card: null, text: null },
  strongest: [],
  corners: null,
  headingFont: null,
  bodyFont: null,
};

describe('a website proposal', () => {
  it('leaves missing colors out and keeps the main color first', () => {
    expect(websiteColors(null)).toEqual([]);
    expect(websiteColors(empty)).toEqual([]);
    expect(
      websiteColors({
        ...empty,
        colors: { ...empty.colors, main: '#112233', accent: '#EE8822' },
        strongest: ['#EE8822', '#112233', '#663377'],
      }),
    ).toEqual(['#112233', '#EE8822', '#663377']);
  });
  it('leaves room for five colors and the picker on a phone', () => {
    const strongest = ['#111111', '#222222', '#333333', '#444444', '#555555', '#666666'];
    expect(
      websiteColors({ ...empty, colors: { ...empty.colors, second: '#000000' }, strongest }),
    ).toEqual(['#000000', ...strongest.slice(0, 4)]);
  });
  it('keeps the strongest colors as dots when there is no main color', () => {
    const strongest = ['#F26D1E', '#1234BB'];
    expect(websiteChoice({ ...empty, strongest })).toEqual({
      look: null,
      second: false,
      colors: strongest,
    });
  });
  it.each(['#123456', '#133457', '#FFFFFF', '#F4E9EE', '#001100', '#000000', '#737478', 'bad'])(
    'does not apply %s as a second color',
    (second) => {
      const colors = { ...empty.colors, main: '#123456', second };
      expect(websiteChoice({ ...empty, colors }).second).toBe(false);
      expect(websiteChoice({ ...empty, colors: { ...colors, accent: '#F49053' } }).look).toEqual({
        mainColor: '#123456',
        accentColor: '#F49053',
      });
    },
  );
  it('passes the picture bytes to the upload flow', async () => {
    const picture = websiteFile({ contentType: 'image/png', data: 'AP+A' });
    expect(picture.type).toBe('image/png');
    expect(new Uint8Array(await picture.arrayBuffer())).toEqual(new Uint8Array([0, 255, 128]));
  });
});
