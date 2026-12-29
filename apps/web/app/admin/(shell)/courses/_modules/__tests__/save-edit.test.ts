import type { SaveModulesBody } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import type { CourseModules } from '../../../../../_api/course-shape';
import type { ModulesAnswer } from '../../_actions/modules';
import type { Change } from '../changes';
import { editOf, withChange, type Edit } from '../edit';
import { saveEdit, type SaveEnd } from '../save-edit';

const COURSE = '22222222-2222-4222-8222-222222222201';
const page = (id: string) => ({
  id,
  title: id,
  description: null,
  content: {
    kind: 'link',
    url: `https://learn.example.org/${id}`,
    completionRule: 'on_confirm',
  } as const,
  started: false,
});
const modules = (revision: number, title: string, ...items: string[]): CourseModules => ({
  courseId: COURSE,
  revision,
  canChange: true,
  modules: [{ id: 'm1', title, items: items.map(page) }],
});
const said = (stored: CourseModules): ModulesAnswer => ({ kind: 'modules', modules: stored });
const CHANGED: ModulesAnswer = { kind: 'modules_changed' };
const LOST: ModulesAnswer = { kind: 'unreachable' };

const mine = (): Edit =>
  withChange(editOf(modules(4, 'The basics', 'a')), {
    do: 'rename_module',
    key: 'm1',
    title: 'Mine',
  });

/** Saves against an API that gives these answers, in order, and tells what it was asked. */
async function saving(edit: Edit, answers: { save?: ModulesAnswer[]; read?: ModulesAnswer[] }) {
  const calls: string[] = [];
  const bodies: SaveModulesBody[] = [];
  const next = (list: ModulesAnswer[] = []): Promise<ModulesAnswer> => {
    const answer = list.shift();
    return answer ? Promise.resolve(answer) : Promise.reject(new Error('no answer left'));
  };
  const end = await saveEdit({
    courseId: COURSE,
    edit,
    isLive: false,
    onSend: () => calls.push('marked'),
    save: (_, body) => {
      calls.push(`save ${body.revision}`);
      bodies.push(body);
      return next(answers.save);
    },
    read: () => {
      calls.push('read');
      return next(answers.read);
    },
  });
  return { end, calls, bodies };
}

describe('saving the modules', () => {
  it('sends them once, with the version they started from', async () => {
    const { end, calls } = await saving(mine(), { save: [said(modules(5, 'Mine', 'a'))] });
    expect(end.kind).toBe('saved');
    expect(calls).toEqual(['marked', 'save 4']);
  });

  it('says that the page showed a draft, and keeps the changes when it is live by now', async () => {
    const live: ModulesAnswer = { kind: 'published_meanwhile' };
    const { end, calls, bodies } = await saving(mine(), { save: [live] });
    expect(bodies).toMatchObject([{ wasPublished: false }]);
    expect(calls).toEqual(['marked', 'save 4']);
    expect(end).toEqual({ kind: 'refused', edit: mine(), failure: live });
  });

  it('brings in what someone else saved, and leaves the next save to the person', async () => {
    const { end, calls } = await saving(mine(), {
      save: [CHANGED],
      read: [said(modules(5, 'The basics', 'a', 'b'))],
    });
    expect(calls).toEqual(['marked', 'save 4', 'read']);
    expect(end).toMatchObject({
      kind: 'merged',
      edit: { revision: 5, draft: [{ title: 'Mine', items: [{ id: 'a' }, { id: 'b' }] }] },
    });
  });

  it('saves again by itself when their change makes no difference here', async () => {
    const { end, calls } = await saving(mine(), {
      save: [CHANGED, said(modules(7, 'Mine', 'a'))],
      read: [said(modules(6, 'The basics', 'a'))],
    });
    expect(end.kind).toBe('saved');
    expect(calls).toEqual(['marked', 'save 4', 'read', 'marked', 'save 6']);
  });

  it('looks first when the last answer was lost, and does not save twice', async () => {
    const first = await saving(mine(), { save: [LOST] });
    expect(first.end).toMatchObject({ kind: 'refused', failure: LOST });
    const again = first.end.kind === 'refused' ? first.end.edit : mine();
    const { end, calls } = await saving(again, { read: [said(modules(5, 'Mine', 'a'))] });
    expect(end.kind).toBe('saved');
    expect(calls).toEqual(['read']);
  });

  it('sends it again when the lost one never arrived', async () => {
    const first = await saving(mine(), { save: [LOST] });
    const again = first.end.kind === 'refused' ? first.end.edit : mine();
    const { end, calls } = await saving(again, {
      read: [said(modules(4, 'The basics', 'a'))],
      save: [said(modules(5, 'Mine', 'a'))],
    });
    expect(end.kind).toBe('saved');
    expect(calls).toEqual(['read', 'marked', 'save 4']);
  });

  it('says why it was refused, with everything still there', async () => {
    const { end } = await saving(mine(), { save: [{ kind: 'conflict' }] });
    expect(end).toEqual({ kind: 'refused', edit: mine(), failure: { kind: 'conflict' } });
  });

  it('counts a call that broke as one without an answer', async () => {
    const { end } = await saving(mine(), {});
    expect(end).toMatchObject({ kind: 'refused', failure: LOST, edit: { sent: [{ since: [] }] } });
  });

  it('never saves over what they changed without a word, not even when it looks the same', async () => {
    const { end } = await saving(mine(), {
      save: [CHANGED],
      read: [said(modules(5, 'Theirs', 'a'))],
    });
    expect(end).toMatchObject({
      kind: 'merged',
      clashes: { shown: ['Mine'] },
      edit: { revision: 5 },
    });
  });

  it('knows a try that arrived while the next one was on its way', async () => {
    const first = await saving(mine(), { save: [LOST] });
    const again = first.end.kind === 'refused' ? first.end.edit : mine();
    const { end, calls } = await saving(again, {
      read: [said(modules(4, 'The basics', 'a')), said(modules(5, 'Mine', 'a'))],
      save: [CHANGED],
    });
    expect(end.kind).toBe('saved');
    expect(calls).toEqual(['read', 'marked', 'save 4', 'read']);
  });
});

const TOOL = '44444444-4444-4444-8444-444444444401';
const START = 'https://tool.example.org/start';
const OWN = 'https://tool.example.org/call?id=7';

const opens = (url: string) => ({ kind: 'lti', toolId: TOOL, url }) as const;
const call = (url: string, title = 'call') => ({ ...page('b'), title, content: opens(url) });
const BASICS = { id: 'm1', title: 'The basics', items: [page('a')] };
const holding = (revision: number, ...items: SavedItems): CourseModules => ({
  ...modules(revision, 'The basics'),
  modules: [{ ...BASICS, items: [page('a'), ...items] }],
});
type SavedItems = CourseModules['modules'][number]['items'];

const FRESH = { ...call(''), key: 'new-1', id: null };
const HOME = { key: 'm1', title: 'The basics' };

/** The page after this was sent and no answer came. */
async function lostAfter(edit: Edit): Promise<Edit> {
  const { end } = await saving(edit, { save: [LOST] });
  if (end.kind !== 'refused') {
    throw new Error(`the save ended as ${end.kind}`);
  }
  return end.edit;
}

const added = (): Edit =>
  withChange(editOf(holding(4)), { do: 'add_item', home: HOME, item: FRESH });
const change = (url: string, title = 'call'): Change => ({
  do: 'change_item',
  home: HOME,
  item: { ...FRESH, title, content: opens(url) },
});
const linkIn = ({ draft }: Edit): unknown =>
  draft.flatMap(({ items }) => items).find(({ id }) => id === 'b')?.content;

describe('a lesson in a tool, sent without a link in a save that got no answer', () => {
  it('is saved once it is stored with the link of the tool, and is not sent again', async () => {
    const { end, calls } = await saving(await lostAfter(added()), {
      read: [said(holding(5, call(START)))],
    });
    expect(end).toMatchObject({ kind: 'saved', modules: { revision: 5 } });
    expect(calls).toEqual(['read']);
  });

  it('has the link someone else gave it meanwhile, which nothing is sent over', async () => {
    const theirs = holding(6, call(OWN));
    const { end, calls } = await saving(await lostAfter(added()), { read: [said(theirs)] });
    expect(end).toEqual({ kind: 'saved', modules: theirs });
    expect(calls).toEqual(['read']);
  });

  it('keeps their link when they changed something else too', async () => {
    const lost = await lostAfter(added());
    const { end, calls } = await saving(lost, { read: [said(holding(7, call(OWN), page('c')))] });
    expect(calls).toEqual(['read']);
    expect(end).toMatchObject({ kind: 'merged', clashes: { shown: [], gone: [] } });
    expect(end.kind === 'merged' && linkIn(end.edit)).toEqual(opens(OWN));
  });

  it('keeps their link under a name typed after the save', async () => {
    const renamed = withChange(await lostAfter(added()), change('', 'Second call'));
    const { end, bodies } = await saving(renamed, {
      read: [said(holding(6, call(OWN)))],
      save: [said(holding(7, call(OWN, 'Second call')))],
    });
    expect(end.kind).toBe('saved');
    expect(bodies[0]?.modules[0]?.items[1]).toEqual({
      id: 'b',
      title: 'Second call',
      description: null,
    });
  });

  it('keeps their link under that name when they changed something else too', async () => {
    const renamed = withChange(await lostAfter(added()), change('', 'Second call'));
    const { end } = await saving(renamed, { read: [said(holding(7, call(OWN), page('c')))] });
    expect(end.kind === 'merged' && linkIn(end.edit)).toEqual(opens(OWN));
  });

  it('is sent with a link typed after the save', async () => {
    const link = 'https://tool.example.org/mine';
    const { end, bodies } = await saving(withChange(await lostAfter(added()), change(link)), {
      read: [said(holding(5, call(START)))],
      save: [said(holding(6, call(link)))],
    });
    expect(end.kind).toBe('saved');
    expect(bodies[0]?.modules[0]?.items[1]).toMatchObject({ id: 'b', content: opens(link) });
  });

  it('is sent without one when a link was typed after the save and taken out again', async () => {
    const lost = await lostAfter(added());
    const { bodies } = await saving([change(OWN), change('')].reduce(withChange, lost), {
      read: [said(holding(5, call(START)))],
      save: [said(holding(6, call(START)))],
    });
    expect(bodies[0]?.modules[0]?.items[1]?.content).toEqual({ kind: 'lti', toolId: TOOL });
  });
});

describe('a tool lesson without a link, lost on the way, and another in the same tool', () => {
  /** What is done with what comes of it: the titles, and which lesson is still to be saved. */
  const lessonsOf = (end: SaveEnd) =>
    end.kind === 'merged' ? end.edit.draft[0]?.items.map(({ id, title }) => [id, title]) : end.kind;
  const BOTH = [
    ['a', 'a'],
    ['b', 'Their graded call'],
    [null, 'call'],
  ];

  it('adds no second one when it did arrive and they added something else', async () => {
    const stored = holding(6, call(START), page('c'));
    const { end, calls } = await saving(await lostAfter(added()), { read: [said(stored)] });
    expect(calls).toEqual(['read']);
    expect(lessonsOf(end)).toEqual([
      ['a', 'a'],
      ['b', 'call'],
      ['c', 'c'],
    ]);
  });

  it('keeps both when a colleague added theirs and this one never arrived', async () => {
    const theirs = holding(5, call(START, 'Their graded call'));
    const { end, calls } = await saving(await lostAfter(added()), { read: [said(theirs)] });
    expect(calls).toEqual(['read']);
    expect(lessonsOf(end)).toEqual(BOTH);
  });

  // It reads the same as the case above, so two to choose from is better than one gone unseen.
  it('keeps both, and sends nothing by itself, when it may be this one renamed', async () => {
    const renamed = holding(6, call(START, 'Their graded call'));
    const { end, calls } = await saving(await lostAfter(added()), { read: [said(renamed)] });
    expect(calls).toEqual(['read']);
    expect(lessonsOf(end)).toEqual(BOTH);
  });
});

describe('a link taken out of a lesson, in a save that got no answer', () => {
  const takenOut = () =>
    withChange(editOf(holding(4, call(OWN))), {
      do: 'change_item',
      home: HOME,
      item: { ...call(''), key: 'b' },
    });

  it('is sent again while the lesson still has the link it had', async () => {
    const { bodies } = await saving(await lostAfter(takenOut()), {
      read: [said(holding(5, call(OWN)))],
      save: [said(holding(6, call(START)))],
    });
    expect(bodies[0]?.modules[0]?.items[1]?.content).toEqual({ kind: 'lti', toolId: TOOL });
  });

  it('is not sent again once the lesson has that of the tool', async () => {
    const { end, calls } = await saving(await lostAfter(takenOut()), {
      read: [said(holding(5, call(START)))],
    });
    expect(end.kind).toBe('saved');
    expect(calls).toEqual(['read']);
  });
});
