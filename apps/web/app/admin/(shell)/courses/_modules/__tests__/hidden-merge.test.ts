import { expect, it } from 'vitest';
import { anItem, moduleId, theModules } from '../../../../../../test/modules';
import { homeOf, type Change } from '../changes';
import { draftOf, savedOf } from '../draft';
import { editOf, reconcile, withChange } from '../edit';
import { pageItem } from '../page-item';

const [guide, review] = [anItem(1, 'Guide'), anItem(2, 'Review')];
const module = { id: moduleId(1), title: 'Basics', items: [guide, review] };
const start = theModules({ modules: [module] });

const hide = (of: 'module' | 'item', hidden = true): Change => ({
  ...{ do: 'hide', of, hidden },
  key: of === 'module' ? module.id : guide.id,
});
const edited = (...changes: Change[]) => changes.reduce(withChange, editOf(start));
/** Somebody else saved this list first. */
const after = (mine: ReturnType<typeof edited>, theirs: Partial<(typeof start.modules)[number]>) =>
  reconcile(mine, {
    ...start,
    revision: start.revision + 1,
    modules: [{ ...module, ...theirs }],
  });

it('hides a lesson and a module over what somebody else saved first', () => {
  const { edit, clashes } = after(edited(hide('module'), hide('item')), { title: 'Intro' });
  expect(edit.draft).toMatchObject([
    { title: 'Intro', hidden: true, items: [{ hidden: true }, { title: 'Review' }] },
  ]);
  expect(edit.draft[0]?.items[1]?.hidden).toBeFalsy();
  expect(clashes.shown).toEqual([]);
});

it.each(['module', 'item'] as const)(
  'leaves a %s that somebody else hid hidden, when it was only hidden and shown here',
  (of) => {
    const theirs = of === 'module' ? { hidden: true } : { items: [{ ...guide, hidden: true }] };
    const { edit } = after(edited(hide(of), hide(of, false)), theirs);
    const [now] = edit.draft;
    expect((of === 'module' ? now : now?.items[0])?.hidden).toBe(true);
  },
);

it('keeps a lesson that somebody else hid hidden when its name changes here', () => {
  const home = { key: module.id, title: module.title };
  const item = { key: guide.id, ...guide, title: 'New guide' };
  const mine = edited({ do: 'change_item', home, item });
  const { edit } = after(mine, { items: [{ ...guide, hidden: true }, review] });
  expect(edit.draft[0]?.items[0]).toMatchObject({ title: 'New guide', hidden: true });
});

it('makes a hidden module that somebody else removed again as a hidden one', () => {
  const mine = edited(hide('module'));
  const home = homeOf(mine.draft[0]!);
  const item = { key: guide.id, ...guide, title: 'New guide' };
  const { edit } = reconcile(withChange(mine, { do: 'change_item', home, item }), {
    ...start,
    revision: start.revision + 1,
    modules: [],
  });
  expect(edit.draft).toMatchObject([{ title: 'Basics', hidden: true }]);
});

it('writes on in a hidden lesson with a day that somebody else removed, and keeps both', () => {
  const page = anItem(3, 'Plan', { content: { kind: 'page', pageId: 'first' } });
  const marks = { hidden: true, opens: { afterDays: 7 } };
  const from = theModules({
    modules: [{ ...module, items: [guide, { ...page, ...marks }] }],
  });
  const mine = editOf(from);
  const was = mine.draft[0]!.items[1]!;
  const item = pageItem(was.key, was, { title: was.title, pageId: 'second' });
  const home = homeOf(mine.draft[0]!);
  const { edit } = reconcile(withChange(mine, { do: 'change_item', home, item }), {
    ...from,
    revision: from.revision + 1,
    modules: [{ ...module, items: [guide] }],
  });
  const again = { id: null, title: 'Plan', content: { pageId: 'second' }, ...marks };
  expect(edit.draft[0]?.items[1]).toMatchObject(again);
});

it('says of a module and its lesson only what was ever hidden, so nothing else changes', () => {
  const was = draftOf(start);
  expect(JSON.stringify(savedOf(was, was))).not.toContain('hidden');
  const { draft } = edited(hide('module'), hide('item'));
  expect(savedOf(draft, was)).toMatchObject([{ hidden: true, items: [{ hidden: true }, {}] }]);
  expect(savedOf(was, draft)).toMatchObject([{ hidden: false, items: [{ hidden: false }, {}] }]);
});

it('knows a save whose answer was lost only by what was hidden in it', () => {
  const mine = edited(hide('module'));
  const sent = { ...mine, sent: [{ draft: mine.draft, since: [] }] };
  expect(after(sent, { hidden: true })).toMatchObject({ isMerged: false, edit: { log: [] } });
  expect(after(sent, {}).isMerged).toBe(true);
});
