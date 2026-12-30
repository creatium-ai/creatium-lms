import { describe, expect, it } from 'vitest';
import { FIELD_ERRORS } from '../../_form/form-copy';
import type { DraftItem } from '../draft';
import { ITEM_ERRORS } from '../editor-copy';
import { checkItem, EMPTY_ITEM, itemValues } from '../item-form';

const PAGE = 'https://learn.example.org/price-talk/';
const LINK = { kind: 'link', url: PAGE, completionRule: 'on_confirm' } as const;
const GAME: DraftItem = {
  key: 'g',
  id: 'g',
  title: 'Pricing game',
  description: null,
  content: { kind: 'scorm' },
  started: true,
};

describe('an item as typed', () => {
  it('is a new one with its title and a description on one line', () => {
    const typed = { ...EMPTY_ITEM, url: PAGE, title: ' Price talk ', description: 'One.\n Two. ' };
    expect(checkItem(typed, null, 'new-2')).toEqual({
      ok: true,
      item: {
        key: 'new-2',
        id: null,
        title: 'Price talk',
        description: 'One. Two.',
        content: LINK,
        started: false,
      },
    });
  });

  it('is called by its address when it has no title, however long that is', () => {
    const named = (url: string) => {
      const checked = checkItem({ ...EMPTY_ITEM, url }, null, 'new-2');
      return checked.ok ? checked.item.title : '';
    };
    expect(named(PAGE)).toBe('learn.example.org/price-talk');
    expect(named(`${PAGE}${'price-'.repeat(60)}`)).toHaveLength(200);
    const cut = `a.example/${'x'.repeat(189)}`;
    expect(named(`https://${cut}🧗`)).toBe(cut);
  });

  it('asks only for the address when that is missing', () => {
    expect(checkItem(EMPTY_ITEM, null, 'new-2')).toEqual({
      ok: false,
      errors: { url: FIELD_ERRORS.url },
    });
  });

  it('says what is wrong with the title and the description together', () => {
    const typed = {
      ...EMPTY_ITEM,
      url: PAGE,
      title: 'a'.repeat(201),
      description: 'b'.repeat(501),
    };
    expect(checkItem(typed, null, 'new-2')).toEqual({ ok: false, errors: ITEM_ERRORS });
  });

  it('renames a package and leaves the rest of it', () => {
    const typed = { ...itemValues(GAME), title: 'Price game' };
    expect(checkItem(typed, GAME, 'g')).toEqual({
      ok: true,
      item: { ...GAME, title: 'Price game' },
    });
    expect(checkItem({ ...typed, title: ' ' }, GAME, 'g')).toEqual({
      ok: false,
      errors: { title: ITEM_ERRORS.title },
    });
  });

  it('needs a title that can be seen, unless it has the one from before', () => {
    const unseen = { title: '\u200b' };
    const errors = { title: ITEM_ERRORS.title };
    const typed = { ...EMPTY_ITEM, url: PAGE, ...unseen };
    expect(checkItem(typed, null, 'new-2')).toEqual({ ok: false, errors });
    expect(checkItem({ ...itemValues(GAME), ...unseen }, GAME, 'g')).toEqual({
      ok: false,
      errors,
    });
    const old = { ...GAME, ...unseen };
    const changed = { ...itemValues(old), description: 'New' };
    expect(checkItem(changed, old, 'g')).toMatchObject({ ok: true, item: unseen });
  });

  it('shows a saved item as it was typed', () => {
    const item: DraftItem = {
      ...GAME,
      content: {
        kind: 'video',
        url: PAGE,
        file: null,
        durationSeconds: 754,
        completionPercent: 80,
      },
    };
    expect(itemValues(item)).toMatchObject({
      kind: 'video',
      title: 'Pricing game',
      minutes: '12',
      seconds: '34',
      percent: '80',
    });
  });

  it('takes a paste with tabs in it, which the API would refuse', () => {
    const typed = { ...EMPTY_ITEM, url: PAGE, title: 'Price\ttalk', description: 'One\ttwo' };
    expect(checkItem(typed, null, 'new-2')).toMatchObject({
      item: { title: 'Price talk', description: 'One two' },
    });
  });
});

describe('an address that is too long', () => {
  it('is told it is too long, not that it is no address', () => {
    const url = `https://learn.example.org/${'a'.repeat(3000)}`;
    expect(checkItem({ ...EMPTY_ITEM, url }, null, 'k')).toEqual({
      ok: false,
      errors: { url: FIELD_ERRORS.urlTooLong },
    });
  });
});
