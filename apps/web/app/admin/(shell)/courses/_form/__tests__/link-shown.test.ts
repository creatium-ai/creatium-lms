import type { LibraryKind } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { checkItem, EMPTY_ITEM, itemValues, type ItemValues } from '../../_modules/item-form';
import { checkItem as checkLibraryItem, EMPTY_ITEM as EMPTY } from '../../_library/item-form';
import {
  asksToRecord,
  EMPTY_LINK,
  filledIn,
  LINK_COPY,
  linkShownOf,
  type Filled,
  type LinkValues,
} from '../link-shown';

const PAGE = 'https://lessons.example.org/1?a=1&b=2';
const CODE = `<iframe src="https://lessons.example.org/1?a=1&amp;b=2" onload="alert(1)"></iframe>`;
const FRAMED = { url: PAGE, activity: 'video', openIn: 'frame' } as const;

type Form = LinkValues & { kind: LibraryKind; url: string };
const form = (over: Partial<Form> = {}): Filled<Form> => ({
  values: { ...EMPTY_LINK, kind: 'link', url: '', ...over },
});
/** The form after each change in turn. */
const after = (start: Filled<Form>, ...changes: Partial<Form>[]): Form =>
  changes.reduce(filledIn, start).values;

describe('a pasted embed code', () => {
  it('becomes its address, inside the course page, and the rest is dropped', () => {
    const { mayRecord, ...values } = after(form(), { url: CODE });
    expect(values).toEqual({ kind: 'link', url: PAGE, activity: 'page', openIn: 'frame' });
    expect(mayRecord).toBe(false);
  });

  it('keeps a label that was chosen first', () => {
    expect(after(form({ activity: 'assessment' }), { url: CODE }).activity).toBe('assessment');
  });

  it('is what it was pasted as', () => {
    const video = after(form({ kind: 'video' }), { url: CODE });
    expect(video).toMatchObject({ kind: 'link', ...FRAMED });
    expect(after(form({ kind: 'coach' }), { url: CODE }).activity).toBe('coach');
  });

  it('stays as typed when it is an address, or a code without a good one', () => {
    expect(after(form(), { url: PAGE })).toEqual(form({ url: PAGE }).values);
    const url = '<iframe src="javascript:alert(1)"></iframe>';
    const bad = after(form(), { url });
    expect(bad).toEqual(form({ url }).values);
    expect(checkItem({ ...EMPTY_ITEM, ...bad } as ItemValues, null, 'new-2')).toMatchObject({
      ok: false,
    });
  });
});

describe('an embed code that is taken out again', () => {
  const FILE = 'https://files.example.org/talk.mp4';

  it.each([
    ['cleared, and an address typed', [{ url: '' }, { url: FILE }]],
    ['replaced at once', [{ url: FILE }]],
    ['taken out letter by letter', [{ url: PAGE.slice(0, 30) }, { url: 'h' }, { url: FILE }]],
    ['replaced after its label was changed', [{ activity: 'assessment' }, { url: FILE }]],
    ['replaced after a second code', [{ url: CODE.replace('/1?', '/2?') }, { url: FILE }]],
  ] as const)('leaves the video that was asked for: %s', (_name, changes) => {
    const values = after(form({ kind: 'video' }), { url: CODE }, ...changes);
    expect(values).toMatchObject({ kind: 'video', url: FILE, openIn: 'tab' });
    const typed = { ...EMPTY_ITEM, ...values, minutes: '2' } as ItemValues;
    const sent = checkItem(typed, null, 'new-2');
    expect(sent).toMatchObject({ ok: true, item: { content: { kind: 'video', url: FILE } } });
  });

  it('leaves a web page that opens in a new tab, as before', () => {
    expect(after(form(), { url: CODE }, { url: '' })).toEqual(form().values);
  });

  it('leaves what was chosen since', () => {
    const chosen = [{ activity: 'assessment' as const }, { url: FILE }];
    expect(after(form(), { url: CODE }, ...chosen).activity).toBe('assessment');
    const link = after(form({ kind: 'video' }), { url: CODE }, { kind: 'link' }, { url: FILE });
    expect(link.kind).toBe('link');
  });

  it('is still there while only its query changes', () => {
    const url = 'https://lessons.example.org/1?embed=true';
    const values = after(form({ kind: 'video' }), { url: CODE }, { url });
    expect(values).toMatchObject({ ...FRAMED, url });
  });
});

describe('the microphone and the camera', () => {
  const asked = { ...EMPTY_LINK, url: PAGE, mayRecord: true };

  it.each([
    ['roleplay', 'frame', true],
    ['coach', 'frame', true],
    ['simulation', 'frame', true],
    ['coach', 'tab', false],
    ['video', 'frame', false],
    ['assessment', 'frame', false],
    ['page', 'frame', false],
  ] as const)('of a %s in a %s: %s', (activity, openIn, may) => {
    const values = { ...asked, activity, openIn };
    expect(asksToRecord(values)).toBe(may);
    expect(linkShownOf(values).mayRecord).toBe(may ? true : undefined);
    expect(linkShownOf({ ...values, mayRecord: false })).not.toHaveProperty('mayRecord');
  });
});

describe('the microphone and the camera, once allowed to a site', () => {
  const allowed = form({ url: PAGE, activity: 'coach', openIn: 'frame', mayRecord: true });
  const OTHER = 'https://other.example.org/1';

  it.each([
    ['another site', [{ url: OTHER }]],
    ['an embed code of another site', [{ url: `<iframe src="${OTHER}"></iframe>` }]],
    ['nothing, and then another site', [{ url: '' }, { url: OTHER }]],
    ['another site and back', [{ url: OTHER }, { url: PAGE }]],
  ])('are off after the address becomes %s', (_name, changes) => {
    const values = after(allowed, ...changes);
    expect(values).toMatchObject({ activity: 'coach', openIn: 'frame', mayRecord: false });
    expect(linkShownOf(values)).not.toHaveProperty('mayRecord');
  });

  it('stay on for another page of the same site, and can be allowed to the new one', () => {
    const page = 'https://lessons.example.org/2';
    expect(after(allowed, { url: page }).mayRecord).toBe(true);
    expect(after(allowed, { url: OTHER }, { mayRecord: true }).mayRecord).toBe(true);
  });

  it('keeps settings only for the same site, also without its https://', () => {
    const bare = { ...allowed, values: { ...allowed.values, url: 'lessons.example.org/1' } };
    for (const url of ['lessons.example.org/2', 'https://lessons.example.org/1']) {
      expect(after(bare, { url }).mayRecord).toBe(true);
    }
    for (const url of ['other.example.org/1', 'https://other.example.org/1', '', 'other']) {
      expect(after(bare, { url }).mayRecord).toBe(false);
    }
    const withPort = { ...bare, values: { ...bare.values, url: 'lessons.example.org:8080/1' } };
    expect(after(withPort, { url: 'other.example.org:8080/1' }).mayRecord).toBe(false);
  });
});

describe('a link as it is sent', () => {
  it('says only what a plain web page is not', () => {
    expect(linkShownOf(EMPTY_LINK)).toEqual({});
    expect(linkShownOf({ activity: 'coach', openIn: 'frame', mayRecord: false })).toEqual({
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
