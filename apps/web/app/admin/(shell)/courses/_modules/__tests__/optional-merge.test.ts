import { expect, it } from 'vitest';
import { anItem, moduleId, theModules } from '../../../../../../test/modules';
import type { DraftItem } from '../draft';
import { editOf, reconcile, withChange } from '../edit';
import { pageItem } from '../page-item';

const home = { key: moduleId(1), title: 'Basics' };
const page = anItem(1, 'Guide', { content: { kind: 'page', pageId: 'first' } });
const required = { key: page.id, ...page };
const optional = { ...required, optional: true };

function afterConflict(original: typeof page, ...edits: DraftItem[]) {
  const module = { id: home.key, title: home.title, items: [original, anItem(2, 'Review')] };
  const start = theModules({ modules: [module] });
  const mine = edits.reduce(
    (edit, item) => withChange(edit, { do: 'change_item', home, item }),
    editOf(start),
  );
  const renamed = { ...module, title: 'Intro' };
  const saved = { ...start, revision: start.revision + 1, modules: [renamed] };
  return reconcile(mine, saved).edit.draft[0];
}

it('keeps a page optional when another author renamed the module first', () => {
  const written = { title: page.title, pageId: 'second' };
  const merged = afterConflict(optional, pageItem(page.id, optional, written));
  expect(merged?.title).toBe('Intro');
  expect(merged?.items[0]).toMatchObject({ optional: true, content: { pageId: written.pageId } });
});

it('keeps Optional off after turning it on and off and replaying a save conflict', () => {
  const off = { ...required, optional: false, title: 'Updated guide' };
  const merged = afterConflict(required, optional, off);
  expect(merged?.items[0]?.title).toBe(off.title);
  expect(merged?.items[0]?.optional).toBeFalsy();
});
