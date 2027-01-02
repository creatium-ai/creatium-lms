import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { anItem, moduleId } from '../../../../../../../test/modules';
import { renderInTheme } from '../../../../../../../test/render';
import { OFF } from '../../../../settings/outside-tools/_copy/screen';
import type { LessonTools } from '../../../_tool/load';
import { noResultFrom, TOOL_COPY as T } from '../../../_tool/tool-copy';
import { applyChange } from '../../changes';
import { draftOf, FIRST_DRAFT, savedOf, type Draft } from '../../draft';
import { EDITOR_COPY, ITEM_ERRORS } from '../../editor-copy';
import { LessonsInOrder } from '../../lessons-in-order';
import { forgetOldPage, markOld } from '../../../../../../_update/old-page';
import { ModulesEditor } from '../../ModulesEditor';
import { ADD_COPY as C, ADD_TOOL, ROW, TITLE } from '../add-copy';

const api = vi.hoisted(() => ({ lessonToolsAction: vi.fn() }));
vi.mock('../../../_tool/tools-action', () => api);
vi.mock('../../../_library/pick/actions', () => ({ findItemsAction: vi.fn() }));
vi.mock('../../../_cover/defaults', () => ({
  DEFAULT_PICTURES: [{ name: 'desk-forest', src: '/one.webp', shows: 'One' }],
}));

const COACH = { id: '44444444-4444-4444-8444-444444444401', name: 'Practice coach' };
const QUIZ = { id: '44444444-4444-4444-8444-444444444402', name: 'Quiz tool' };
const LINK = 'https://coach.example.org/call';
const OTHER_LINK = 'https://quiz.example.org/prices';
const SETTINGS = '/admin/settings/outside-tools';
const packages = { note: null, ready: vi.fn(), take: vi.fn(), read: vi.fn(), refresh: vi.fn() };
let latest: Draft = [];

function Held({ start, inOrder }: { start: Draft; inOrder?: boolean }) {
  const [draft, setDraft] = useState(start);
  latest = draft;
  const apply = (change: Parameters<typeof applyChange>[1]) =>
    setDraft((now) => applyChange(now, change));
  return (
    <LessonsInOrder.Provider value={inOrder}>
      <ModulesEditor draft={draft} apply={apply} packages={packages} busy={false} />
    </LessonsInOrder.Provider>
  );
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => userEvent.click(button(name));
const box = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });
const type = (name: string, value: string) => fireEvent.change(box(name), { target: { value } });
const TOOL_CARD = `${ROW.tool} Connected service`;
const chosen = () => screen.findByRole('combobox', { name: T.tool });
const choose = async (name: string) => {
  await userEvent.click(await chosen());
  await userEvent.click(screen.getByRole('option', { name }));
};
const told = () => screen.getByRole('dialog').textContent;
const lessons = () => latest.flatMap(({ items }) => items);
/** What a save sends of every lesson. */
const sent = () => savedOf(latest, FIRST_DRAFT).flatMap(({ items }) => items.map((i) => i.content));
const answers = (view: LessonTools) => api.lessonToolsAction.mockResolvedValue(view);

async function openTool(inOrder?: boolean): Promise<void> {
  renderInTheme(<Held start={FIRST_DRAFT} inOrder={inOrder} />);
  await press(EDITOR_COPY.addItemTo('Module 1'));
  await press(TOOL_CARD);
}

beforeEach(() => {
  vi.resetAllMocks();
  answers({ kind: 'list', tools: [COACH, QUIZ] });
});
afterEach(cleanup);

describe('adding a lesson in an outside tool', () => {
  it('asks for the tools only once its step is open', async () => {
    renderInTheme(<Held start={FIRST_DRAFT} />);
    await press(EDITOR_COPY.addItemTo('Module 1'));
    expect(api.lessonToolsAction).not.toHaveBeenCalled();
    await press(TOOL_CARD);
    expect(screen.getByRole('dialog', { name: TITLE.tool })).toBeTruthy();
    expect(await chosen()).toBeTruthy();
    await press(C.back);
    expect(document.activeElement).toBe(button(TOOL_CARD));
  });

  it('takes the tool, a name and a link, and says what goes in where', async () => {
    await openTool();
    await choose(QUIZ.name);
    expect(told()).toContain(`${QUIZ.name}, in Module 1`);
    type(C.name, 'Price quiz');
    type(T.link, LINK);
    expect(told()).toContain('Price quiz, in Module 1');
    await press(ADD_TOOL);
    expect(lessons()).toMatchObject([
      { title: 'Price quiz', content: { kind: 'lti', toolId: QUIZ.id, url: LINK } },
    ]);
  });

  it('stays open for the next one, with the same tool', async () => {
    await openTool();
    await choose(QUIZ.name);
    const optional = () => screen.getByRole('switch', { name: 'Optional' });
    await userEvent.click(optional());
    await press(ADD_TOOL);
    expect(lessons()[0]?.optional).toBe(true);
    expect(optional().getAttribute('aria-checked')).toBe('false');
    expect(told()).toContain(`${QUIZ.name} added to Module 1.`);
    await press(EDITOR_COPY.added);
    expect(lessons()).toHaveLength(1);
    type(C.name, 'Second quiz');
    await press(EDITOR_COPY.added);
    expect(lessons().map(({ title }) => title)).toEqual([QUIZ.name, 'Second quiz']);
    expect(sent()).toEqual([
      { kind: 'lti', toolId: QUIZ.id },
      { kind: 'lti', toolId: QUIZ.id },
    ]);
  });

  it('asks for a tool where there are several, and has the only one chosen', async () => {
    await openTool();
    await chosen();
    await press(ADD_TOOL);
    expect(told()).toContain(T.toolNeeded);
    expect(document.activeElement).toBe(await chosen());
    expect(lessons()).toEqual([]);
    cleanup();
    answers({ kind: 'list', tools: [COACH] });
    await openTool();
    expect((await chosen()).textContent).toContain(COACH.name);
  });

  it('keeps a link that was typed before the first tool was chosen', async () => {
    await openTool();
    await chosen();
    type(T.link, LINK);
    await choose(QUIZ.name);
    await press(ADD_TOOL);
    expect(sent()).toEqual([{ kind: 'lti', toolId: QUIZ.id, url: LINK }]);
  });

  it('forgets a link typed for one tool when another is chosen', async () => {
    await openTool();
    await choose(COACH.name);
    type(T.link, 'the call');
    await press(ADD_TOOL);
    await choose(QUIZ.name);
    expect(box(T.link).value).toBe('');
    expect(told()).not.toContain('starts with https://');
    await press(ADD_TOOL);
    expect(sent()).toEqual([{ kind: 'lti', toolId: QUIZ.id }]);
  });

  it('shows the name error and focuses the field for an invisible title', async () => {
    await openTool();
    await choose(COACH.name);
    type(C.name, '\u200b');
    await press(ADD_TOOL);
    expect(lessons()).toEqual([]);
    expect(told()).toContain(ITEM_ERRORS.title);
    expect(document.activeElement).toBe(box(C.name));
  });

  it('says what is wrong with a link', async () => {
    await openTool();
    await choose(COACH.name);
    type(T.link, 'the call');
    await press(ADD_TOOL);
    expect(told()).toContain('starts with https://');
    expect(document.activeElement).toBe(box(T.link));
  });
});

describe('where there is no tool to choose', () => {
  it('skips the automatic focus check on an old page', async () => {
    answers({ kind: 'none', settings: SETTINGS });
    await openTool();
    await screen.findByText(T.noneYet);
    markOld();
    try {
      fireEvent.focus(window);
      expect(api.lessonToolsAction).toHaveBeenCalledTimes(1);
    } finally {
      forgetOldPage();
    }
  });

  it('leads to Settings, in a tab of its own, for who may add one', async () => {
    answers({ kind: 'none', settings: SETTINGS });
    await openTool();
    const link = await screen.findByRole('link', { name: `${T.toSettings} (opens in a new tab)` });
    expect(link.getAttribute('href')).toBe(SETTINGS);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(told()).toContain(T.noneYet);
    expect(screen.queryByRole('button', { name: ADD_TOOL })).toBeNull();
    // Nothing is about to be added, so the bar at the bottom has no picture of it.
    expect(document.querySelectorAll('[data-sign]')).toHaveLength(0);
  });

  it('looks again when somebody comes back from Settings', async () => {
    answers({ kind: 'none', settings: SETTINGS });
    await openTool();
    await screen.findByText(T.noneYet);
    answers({ kind: 'list', tools: [COACH] });
    fireEvent.focus(window);
    expect((await chosen()).textContent).toContain(COACH.name);
    expect(document.querySelectorAll('[data-sign]')).toHaveLength(1);
    fireEvent.focus(window);
    expect(api.lessonToolsAction).toHaveBeenCalledTimes(2);
  });

  it('says who can add one to somebody who may not', async () => {
    answers({ kind: 'none', settings: null });
    await openTool();
    await waitFor(() => expect(told()).toContain(T.askAdmin));
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('can be asked again when the list did not come', async () => {
    api.lessonToolsAction.mockRejectedValueOnce(new Error('offline'));
    await openTool();
    expect((await screen.findByRole('alert')).textContent).toContain(T.noList);
    await press(T.retry);
    expect(await chosen()).toBeTruthy();
  });
});

describe('while tools are off on this server', () => {
  it('says so where the tools would be, and adds nothing', async () => {
    answers({ kind: 'list', tools: [COACH], isOff: true });
    await openTool();
    expect(await screen.findByText(OFF.title)).toBeTruthy();
    expect(told()).toContain(OFF.body);
    expect(screen.queryByRole('button', { name: ADD_TOOL })).toBeNull();
    expect(document.querySelectorAll('[data-sign]')).toHaveLength(0);
  });
});

describe('changing a lesson in an outside tool', () => {
  const content = { kind: 'lti', toolId: COACH.id, url: LINK } as const;
  const change = async (started: boolean) => {
    const items = [anItem(1, 'First call', { content, started })];
    const start = draftOf({ modules: [{ id: moduleId(1), title: 'One', items }] });
    renderInTheme(<Held start={start} />);
    await press(EDITOR_COPY.itemActions('First call'));
    await userEvent.click(screen.getByRole('menuitem', { name: EDITOR_COPY.change }));
    return chosen();
  };

  it('changes its name, its link and its tool', async () => {
    expect((await change(false)).textContent).toContain(COACH.name);
    await choose(QUIZ.name);
    type(C.name, 'Second call');
    type(T.link, OTHER_LINK);
    await press(EDITOR_COPY.save);
    expect(lessons()).toMatchObject([
      { title: 'Second call', content: { kind: 'lti', toolId: QUIZ.id, url: OTHER_LINK } },
    ]);
  });

  it('does not take the link of one tool to another', async () => {
    await change(false);
    await choose(QUIZ.name);
    expect(box(T.link).value).toBe('');
    await press(EDITOR_COPY.save);
    expect(sent()).toEqual([{ kind: 'lti', toolId: QUIZ.id }]);
  });

  it('gives the first tool its link back', async () => {
    await change(false);
    await choose(QUIZ.name);
    type(T.link, OTHER_LINK);
    await choose(COACH.name);
    expect(box(T.link).value).toBe(LINK);
    await press(EDITOR_COPY.save);
    expect(sent()).toEqual([content]);
  });

  it('takes a new name alone while tools are off', async () => {
    answers({ kind: 'list', tools: [COACH, QUIZ], isOff: true });
    const tool = await change(false);
    expect(tool.textContent).toContain(COACH.name);
    expect(tool.getAttribute('aria-disabled') ?? String((tool as HTMLButtonElement).disabled)).toBe(
      'true',
    );
    expect(box(T.link).disabled).toBe(true);
    expect(told()).toContain(OFF.title);
    type(C.name, 'Second call');
    await press(EDITOR_COPY.save);
    expect(lessons()).toMatchObject([{ title: 'Second call', content }]);
  });

  it('keeps the tool once people have opened it', async () => {
    const tool = await change(true);
    expect(tool.getAttribute('aria-disabled') ?? String((tool as HTMLButtonElement).disabled)).toBe(
      'true',
    );
    expect(told()).toContain(EDITOR_COPY.kindFixed);
    type(C.name, 'Second call');
    await press(EDITOR_COPY.save);
    expect(lessons()).toMatchObject([{ title: 'Second call', content }]);
  });
});

describe('a tool that never sent a result', () => {
  const SILENT = { ...COACH, hasResults: false };
  const HEARD = { ...QUIZ, hasResults: true };
  const tellsOf = () => screen.getByRole('dialog').textContent?.includes(noResultFrom()) ?? false;

  it('is said to keep the next lesson locked, once it is chosen', async () => {
    answers({ kind: 'list', tools: [SILENT, HEARD] });
    await openTool(true);
    await chosen();
    expect(tellsOf()).toBe(false);
    await choose(SILENT.name);
    expect(tellsOf()).toBe(true);
    await userEvent.click(screen.getByRole('switch', { name: 'Optional' }));
    expect(tellsOf()).toBe(false);
    await choose(HEARD.name);
    expect(tellsOf()).toBe(false);
  });

  it.each([
    ['the lessons open in any order', false, SILENT],
    ['the order is not known', undefined, SILENT],
    ['an older server says nothing of results', true, COACH],
  ])('is no matter where %s', async (_, inOrder, tool) => {
    answers({ kind: 'list', tools: [tool] });
    await openTool(inOrder);
    await chosen();
    expect(tellsOf()).toBe(false);
  });
});
