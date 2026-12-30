import { describe, expect, it } from 'vitest';
import { EMPTY_ITEM, type ItemValues } from '../../item-form';
import { notAsAdded, notChanged } from '../change-copy';
import { keepTyped } from '../keep-typed';

const video = (changes: Partial<ItemValues> = {}): ItemValues => ({
  ...EMPTY_ITEM,
  kind: 'video',
  url: 'https://media.example.org/old.mp4',
  minutes: '4',
  seconds: '0',
  title: 'Discovery',
  ...changes,
});
const NEW_LINK = 'https://media.example.org/new.mp4';

describe('what was typed, on the item as it is now', () => {
  it('requires fresh recording consent when a retry keeps a link to another site', () => {
    const empty = { ...EMPTY_ITEM, kind: 'link' } as const;
    const typed = { ...empty, url: 'https://mine.example.org/coach' };
    const now = { ...typed, url: 'https://other.example.org/coach', mayRecord: true };
    const merged = keepTyped(empty, typed, now);
    expect(merged.values).toMatchObject({ url: typed.url, mayRecord: false });
    const notice = 'Microphone and camera access was turned off because the site changed.';
    expect(notAsAdded(merged.clashes)).toContain(notice);
    expect(notChanged({ kind: 'conflict' }, merged.clashes)).toContain(notice);
    const sameSite = keepTyped(empty, typed, { ...now, url: 'https://mine.example.org/other' });
    expect(sameSite.values.mayRecord).toBe(true);
    expect(notAsAdded(sameSite.clashes)).not.toContain(notice);
  });

  it('keeps what the person changed and takes the rest as it now is', () => {
    const merged = keepTyped(video(), video({ minutes: '5' }), video({ url: NEW_LINK }));
    expect(merged).toEqual({ values: video({ url: NEW_LINK, minutes: '5' }), clashes: [] });
  });

  it('names a field both changed, with what the other one saved, and keeps the typed one', () => {
    const merged = keepTyped(video(), video({ title: 'Mine' }), video({ title: 'Theirs' }));
    expect(merged.values.title).toBe('Mine');
    expect(merged.clashes).toEqual([{ label: 'Title', theirs: 'Theirs' }]);
  });

  it('is no clash where both typed the same', () => {
    const same = video({ title: 'Ours' });
    expect(keepTyped(video(), same, same).clashes).toEqual([]);
  });

  it('gives the length as one field, as minutes and seconds', () => {
    const merged = keepTyped(video(), video({ minutes: '5' }), video({ seconds: '30' }));
    expect(merged.values).toMatchObject({ minutes: '5', seconds: '0' });
    expect(merged.clashes).toEqual([{ label: 'Length', theirs: '4:30' }]);
  });

  it('keeps the whole link together when the other one made it another kind', () => {
    const theirs = video({ kind: 'link', url: NEW_LINK });
    const merged = keepTyped(video(), video({ minutes: '5' }), theirs);
    expect(merged.values).toMatchObject({ kind: 'video', url: video().url, minutes: '5' });
    expect(merged.clashes).toEqual([{ label: 'Link', theirs: NEW_LINK }]);
  });
});
