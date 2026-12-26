import { describe, expect, it } from 'vitest';
import type { CourseModules } from '../../../../../_api/course-shape';
import { aFilm } from '../../../../../../test/modules';
import type { Change } from '../changes';
import { savedOf, type DraftItem } from '../draft';
import {
  asNew,
  asSent,
  editOf,
  isChanged,
  lostWith,
  NEW_EDIT,
  reconcile,
  withChange,
  type Edit,
} from '../edit';

const COURSE = '22222222-2222-4222-8222-222222222201';
const link = (name: string) =>
  ({
    kind: 'link',
    url: `https://learn.example.org/${name}`,
    completionRule: 'on_confirm',
  }) as const;
const saved = (id: string, title = id) => ({
  id,
  title,
  description: null,
  content: link(id),
  started: false,
});
const stored = (revision: number, ...modules: CourseModules['modules']): CourseModules => ({
  courseId: COURSE,
  revision,
  canChange: true,
  modules,
});
const BASICS = { id: 'm1', title: 'The basics', items: [saved('a')] };

const typed = (key: string, title: string): DraftItem => ({
  key,
  id: null,
  title,
  description: null,
  content: link(title),
  started: false,
});
const add = (module: string, item: DraftItem): Change => ({
  do: 'add_item',
  home: { key: module, title: 'The basics' },
  item,
});
const names = ({ draft }: Edit): string[] =>
  draft.map(({ title, items }) => `${title}: ${items.map((item) => item.title).join(', ')}`);

describe('changing the modules of a course', () => {
  it('knows whether anything is different from what is saved', () => {
    const start = editOf(stored(4, BASICS));
    expect(isChanged(start)).toBe(false);
    const more = withChange(start, add('m1', typed('new-1', 'b')));
    expect(isChanged(more)).toBe(true);
    expect(isChanged(NEW_EDIT)).toBe(false);
  });

  it('leaves everything alone when nobody saved in between', () => {
    const mine = withChange(editOf(stored(4, BASICS)), add('m1', typed('new-1', 'b')));
    expect(reconcile(mine, stored(4, BASICS))).toMatchObject({ edit: mine, isMerged: false });
  });

  it('brings in what someone else saved, and says so', () => {
    const mine = withChange(editOf(stored(4, BASICS)), add('m1', typed('new-1', 'b')));
    const theirs = stored(5, BASICS, { id: 'm2', title: 'Practice', items: [saved('c')] });
    const { edit, isMerged } = reconcile(mine, theirs);
    expect(isMerged).toBe(true);
    expect(edit.revision).toBe(5);
    expect(names(edit)).toEqual(['The basics: a, b', 'Practice: c']);
  });

  it('says nothing when their save changes nothing on this page', () => {
    const mine = withChange(editOf(stored(4, BASICS)), add('m1', typed('new-1', 'b')));
    const { edit, isMerged } = reconcile(mine, stored(6, BASICS));
    expect({ isMerged, revision: edit.revision }).toEqual({ isMerged: false, revision: 6 });
  });
});

describe('a save whose answer was lost', () => {
  const after = stored(1, { id: 'm1', title: 'Untitled', items: [saved('x', 'a')] });
  const item = { ...typed('new-2', 'a'), content: link('x') };
  const sent = asSent(withChange(NEW_EDIT, add('new-1', item)));

  it('is known again by what is stored, and is over then', () => {
    const { edit, isMerged } = reconcile(sent, after);
    expect({ isMerged, changed: isChanged(edit) }).toEqual({ isMerged: false, changed: false });
  });

  it('goes on with what was done after it, under the ids it got', () => {
    const later = [
      { do: 'rename_module', key: 'new-1', title: 'The basics' } as const,
      {
        do: 'change_item',
        home: { key: 'new-1', title: 'x' },
        item: { ...item, title: 'A' },
      } as const,
      add('new-1', typed('new-3', 'b')),
    ].reduce(withChange, sent);
    const { edit } = reconcile(later, after);
    expect(names(edit)).toEqual(['The basics: A, b']);
    expect(edit.draft[0]).toMatchObject({ key: 'm1', id: 'm1' });
    expect(edit.draft[0]?.items.map(({ key, id }) => [key, id])).toEqual([
      ['x', 'x'],
      ['new-3', null],
    ]);
    expect(edit.log).toMatchObject([{ key: 'm1' }, { item: { id: 'x' } }, { home: { key: 'm1' } }]);
  });

  it('can still arrive while nothing else was saved, also after a reload', () => {
    const { edit } = reconcile(sent, stored(0));
    expect(edit).toEqual(sent);
    const { edit: over, isMerged } = reconcile(edit, after);
    expect({ isMerged, changed: isChanged(over) }).toEqual({ isMerged: false, changed: false });
  });

  it('is still looked for after another try that was not answered either', () => {
    const twice = asSent(withChange(sent, add('new-1', typed('new-3', 'b'))));
    expect(twice.sent).toHaveLength(2);
    expect(asSent(twice)).toBe(twice);
    const { edit, isMerged } = reconcile(twice, after);
    expect(isMerged).toBe(false);
    expect(names(edit)).toEqual(['Untitled: a, b']);
    expect(edit.log).toHaveLength(1);
  });

  it('knows a tool that was sent without a link, and is stored with that of the tool', () => {
    const tool = (url: string) => ({ kind: 'lti', toolId: COURSE, url }) as const;
    const start = editOf(stored(4, BASICS));
    const mine = asSent(
      withChange(start, add('m1', { ...typed('new-1', 'call'), content: tool('') })),
    );
    const call = { ...saved('b', 'call'), content: tool('https://tool.example.org/start') };
    const own = stored(5, { ...BASICS, items: [saved('a'), call] });
    expect(names(reconcile(mine, own).edit)).toEqual(['The basics: a, call']);
    const later = stored(6, { ...BASICS, items: [saved('a'), call, saved('c')] });
    const { edit } = reconcile(mine, later);
    expect(names(edit)).toEqual(['The basics: a, call, c']);
    expect(isChanged(edit)).toBe(false);
  });

  it('adds nothing twice when someone else saved after it', () => {
    const theirs = stored(
      2,
      { id: 'm1', title: 'Untitled', items: [saved('x', 'a')] },
      { id: 'm2', title: 'Practice', items: [] },
    );
    const { edit, isMerged } = reconcile(sent, theirs);
    expect(isMerged).toBe(true);
    expect(names(edit)).toEqual(['Untitled: a', 'Practice: ']);
    expect(edit.draft[0]?.items[0]).toMatchObject({ key: 'x', id: 'x' });
  });

  it('is not taken for untouched when someone put back what it changed', () => {
    const mine = asSent(
      withChange(editOf(stored(4, BASICS)), { do: 'rename_module', key: 'm1', title: 'Mine' }),
    );
    expect(reconcile(mine, stored(6, BASICS)).isMerged).toBe(true);
  });
});

it('leaves out what only an upload can put back when the course is made again', () => {
  const film = { ...saved('film'), content: aFilm() };
  const before = editOf(stored(4, { ...BASICS, items: [saved('a'), film] }));
  const picked = { ...typed('new-7', 'picked'), content: aFilm(), libraryItemId: 'in the library' };
  const again = asNew(withChange(before, add('m1', picked)));
  expect(names(again)).toEqual(['The basics: a, picked']);
  expect(lostWith(before)).toEqual(['film']);
  const [module] = savedOf(again.draft, []);
  expect(module?.items.every((item) => item.content ?? item.libraryItemId)).toBe(true);
});

it('keeps all of a course that is made again when someone changes the new one', () => {
  const again = asNew(editOf(stored(4, BASICS)));
  const theirs = stored(1, { id: 'm9', title: 'Theirs', items: [] });
  expect(names(reconcile(again, theirs).edit)).toEqual(['Theirs: ', 'The basics: a']);
});
