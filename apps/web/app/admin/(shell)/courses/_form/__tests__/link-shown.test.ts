import { describe, expect, it } from 'vitest';
import { checkItem, EMPTY_ITEM, itemValues } from '../../_modules/item-form';
import { checkItem as checkLibraryItem, EMPTY_ITEM as EMPTY } from '../../_library/item-form';
import { EMPTY_LINK, LINK_COPY, linkShownOf, withEmbed } from '../link-shown';

const PAGE = 'https://lessons.example.org/1?a=1&b=2';
const CODE = `<iframe src="https://lessons.example.org/1?a=1&amp;b=2" onload="alert(1)"></iframe>`;
const typed = { ...EMPTY_LINK, kind: 'link' as const, url: CODE };
const FRAMED = { url: PAGE, activity: 'video', openIn: 'frame' } as const;

describe('a pasted embed code', () => {
  it('becomes its address, inside the course page, and the rest is dropped', () => {
    expect(withEmbed(typed)).toEqual({
      kind: 'link',
      url: PAGE,
      activity: 'page',
      openIn: 'frame',
    });
  });

  it('keeps a label that was chosen first', () => {
    expect(withEmbed({ ...typed, activity: 'assessment' }).activity).toBe('assessment');
  });

  it('is what it was pasted as', () => {
    expect(withEmbed({ ...typed, kind: 'video' })).toMatchObject({ kind: 'link', ...FRAMED });
    expect(withEmbed({ ...typed, kind: 'coach' })).toMatchObject({ activity: 'coach' });
  });

  it('stays as typed when it is an address, or a code without a good one', () => {
    const plain = { ...typed, url: PAGE };
    expect(withEmbed(plain)).toBe(plain);
    const bad = { ...typed, url: '<iframe src="javascript:alert(1)"></iframe>' };
    expect(withEmbed(bad)).toBe(bad);
    expect(checkItem({ ...EMPTY_ITEM, ...bad }, null, 'new-2')).toMatchObject({ ok: false });
  });
});

describe('a link as it is sent', () => {
  it('says only what a plain web page is not', () => {
    expect(linkShownOf(EMPTY_LINK)).toEqual({});
    expect(linkShownOf({ activity: 'coach', openIn: 'frame' })).toEqual({
      activity: 'coach',
      openIn: 'frame',
    });
  });

  it('goes in a course with its label, and comes back to the form', () => {
    const checked = checkItem({ ...EMPTY_ITEM, ...FRAMED }, null, 'new-2');
    expect(checked).toMatchObject({ ok: true, item: { content: FRAMED } });
    expect(checked.ok && itemValues(checked.item)).toMatchObject(FRAMED);
  });

  it('goes in the library with its label', () => {
    const checked = checkLibraryItem({ ...EMPTY, ...FRAMED, title: 'Lesson' });
    expect(checked).toMatchObject({ ok: true, body: { content: FRAMED } });
  });

  it('needs https to show inside the page', () => {
    const url = 'http://lessons.example.org/1';
    const errors = { url: LINK_COPY.needsHttps };
    const values = { ...FRAMED, url, title: 'Lesson' };
    expect(checkItem({ ...EMPTY_ITEM, ...values }, null, 'new-2')).toEqual({ ok: false, errors });
    expect(checkLibraryItem({ ...EMPTY, ...values })).toEqual({ ok: false, errors });
    expect(checkItem({ ...EMPTY_ITEM, ...values, openIn: 'tab' }, null, 'new-2').ok).toBe(true);
  });
});
