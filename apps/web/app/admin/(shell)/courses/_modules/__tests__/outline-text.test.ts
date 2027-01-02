import { expect, it } from 'vitest';
import { anItem, moduleId, theModules } from '../../../../../../test/modules';
import { homeOf, type Change } from '../changes';
import { draftOf, sameDraft, savedOf } from '../draft';
import { editOf, reconcile, withChange } from '../edit';

const [guide, review] = [anItem(1, 'Guide'), anItem(2, 'Review')];
const module = { id: moduleId(1), title: 'Basics', items: [guide, review] };
const start = theModules({ modules: [module] });

const write = (of: 'module' | 'item', text: string | null): Change => ({
  do: 'write_text',
  of,
  key: of === 'module' ? module.id : review.id,
  text,
});
const edited = (...changes: Change[]) => changes.reduce(withChange, editOf(start));
/** Somebody else saved this list first. */
const after = (mine: ReturnType<typeof edited>, theirs: Partial<(typeof start.modules)[number]>) =>
  reconcile(mine, {
    ...start,
    revision: start.revision + 1,
    modules: [{ ...module, ...theirs }],
  });

it('sends a text only where there is or was one', () => {
  const was = draftOf(start);
  expect(JSON.stringify(savedOf(was, was))).not.toContain('text');
  const { draft } = edited(write('module', 'Well done.'), write('item', 'Read on.'));
  expect(sameDraft(draft, was)).toBe(false);
  expect(savedOf(draft, was)).toMatchObject([
    { textBelow: 'Well done.', items: [{}, { textAbove: 'Read on.' }] },
  ]);
  expect(savedOf(was, draft)).toMatchObject([
    { textBelow: null, items: [{}, { textAbove: null }] },
  ]);
});

it('moves with its lesson', () => {
  const place = { moduleKey: module.id, index: 0 };
  const { draft } = edited(write('item', 'Read on.'), { do: 'move_item', key: review.id, place });
  expect(draft[0]?.items.map(({ title, textAbove }) => [title, textAbove])).toEqual([
    ['Review', 'Read on.'],
    ['Guide', undefined],
  ]);
});

it.each(['module', 'item'] as const)('is kept over what somebody else saved for a %s', (of) => {
  const mine = edited(write(of, 'Mine'));
  const textIn = ({ edit }: ReturnType<typeof after>) =>
    of === 'module' ? edit.draft[0]?.textBelow : edit.draft[0]?.items[1]?.textAbove;
  const theirs = (text: string) =>
    of === 'module' ? { textBelow: text } : { items: [guide, { ...review, textAbove: text }] };
  const renamed = after(mine, { title: 'Intro' });
  expect([textIn(renamed), renamed.edit.draft[0]?.title]).toEqual(['Mine', 'Intro']);
  const both = after(mine, theirs('Theirs'));
  expect(textIn(both)).toBe('Mine');
  expect(both.clashes.shown).toEqual([of === 'module' ? 'Basics' : 'Review']);
  const undone = after(edited(write(of, 'Mine'), write(of, null)), theirs('Theirs'));
  expect(textIn(undone)).toBe('Theirs');
});

it('comes back with a module that somebody else removed', () => {
  const mine = edited(write('module', 'Well done.'));
  const home = homeOf(mine.draft[0]!);
  const item = { key: guide.id, ...guide, title: 'New guide' };
  const { edit } = reconcile(withChange(mine, { do: 'change_item', home, item }), {
    ...start,
    revision: start.revision + 1,
    modules: [],
  });
  expect(edit.draft).toMatchObject([{ title: 'Basics', textBelow: 'Well done.' }]);
});
