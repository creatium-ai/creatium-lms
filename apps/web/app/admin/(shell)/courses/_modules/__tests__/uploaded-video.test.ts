import { SaveModulesBody } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { aFilm, anItem, itemId, moduleId, theModules } from '../../../../../../test/modules';
import { FIELD_ERRORS } from '../../_form/form-copy';
import { applyChange, type Change } from '../changes';
import { draftOf, needsUpload, savedOf, type DraftItem } from '../draft';
import { checkItem, hasFile, itemValues } from '../item-form';
import { redo } from '../merge';

const film = anItem(3, 'Ladders', { content: aFilm(), started: true });
const STORED = theModules({
  modules: [{ id: moduleId(1), title: 'One', items: [film, anItem(4, 'After')] }],
});
const WAS = draftOf(STORED);
const ITEM = WAS[0]!.items[0]!;
const home = { key: moduleId(1), title: 'One' };
const edited = (typed: Partial<ReturnType<typeof itemValues>>, was = ITEM): DraftItem => {
  const checked = checkItem({ ...itemValues(was), ...typed }, was, was.key);
  if (!checked.ok) {
    throw new Error(JSON.stringify(checked.errors));
  }
  return checked.item;
};
const change = (item: DraftItem): Change => ({ do: 'change_item', home, item });
const sent = (item: DraftItem) => savedOf(applyChange(WAS, change(item)), WAS)[0]?.items[0];

describe('the form of a lesson with an uploaded video', () => {
  it('asks for no address, and keeps the file when the words change', () => {
    const item = edited({ title: 'Safe ladders', description: 'Watch first.' });
    expect(item.content).toEqual(aFilm());
    expect(sent(item)).toEqual({
      id: itemId(3),
      title: 'Safe ladders',
      description: 'Watch first.',
    });
  });

  it('changes how much is to be watched, in a shape the API takes', () => {
    const item = edited({ percent: '40' });
    expect(item.content).toEqual(aFilm({ completionPercent: 40 }));
    const saved = sent(item);
    expect(saved?.content).toMatchObject({ kind: 'video', completionPercent: 40 });
    expect(saved?.content).not.toHaveProperty('url');
    const modules = [{ title: 'One', items: [saved] }];
    expect(SaveModulesBody.safeParse({ revision: 1, modules }).success).toBe(true);
  });

  it('says what is wrong with the share to watch', () => {
    expect(checkItem({ ...itemValues(ITEM), percent: '0' }, ITEM, ITEM.key)).toEqual({
      ok: false,
      errors: { percent: FIELD_ERRORS.percent },
    });
  });

  it('leaves one just picked from the library a copy of what is there', () => {
    const picked = { ...ITEM, key: 'new-2', id: null, libraryItemId: COURSE_ID };
    expect(hasFile(picked)).toBe(false);
    const item = edited({ title: 'Ours', percent: '40' }, picked);
    expect(item).toMatchObject({ title: 'Ours', libraryItemId: COURSE_ID, content: aFilm() });
    const [module] = savedOf([{ ...WAS[0]!, items: [item] }], []);
    expect(module?.items).toEqual([{ title: 'Ours', description: null, libraryItemId: COURSE_ID }]);
    expect([needsUpload(picked), needsUpload(ITEM)]).toEqual([false, true]);
  });
});

describe('a lesson with an uploaded video that someone else changed too', () => {
  const newer = aFilm({ completionPercent: 90 }, '77777777-7777-4777-8777-777777777702');
  const again = (theirs: Change, mine: DraftItem) =>
    redo({ base: WAS, stored: applyChange(WAS, theirs) }, [change(mine)]).draft;
  const replaced = draftOf({
    modules: [{ ...STORED.modules[0]!, items: [{ ...film, content: newer }] }],
  });

  it('plays the file they uploaded, at the share chosen here', () => {
    const { draft } = redo({ base: WAS, stored: replaced }, [change(edited({ percent: '40' }))]);
    expect(draft[0]?.items[0]?.content).toEqual({ ...newer, completionPercent: 40 });
  });

  it('is not taken away with the file they uploaded since', () => {
    const { draft } = redo({ base: WAS, stored: replaced }, [{ do: 'remove_item', item: ITEM }]);
    expect(draft[0]?.items).toHaveLength(1);
  });

  it('does not come back once they removed it: its file went with it', () => {
    const draft = again({ do: 'remove_item', item: ITEM }, edited({ title: 'Mine' }));
    expect(draft[0]?.items.map(({ title }) => title)).toEqual(['After']);
  });
});
