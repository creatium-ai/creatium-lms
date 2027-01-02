import { cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import { LessonAddons, type LessonAddon } from '../../../_addons/LessonAddons';
import { TOOL_COPY as T } from '../../../_tool/tool-copy';
import { applyChange } from '../../changes';
import { FIRST_DRAFT, type Draft } from '../../draft';
import { EDITOR_COPY } from '../../editor-copy';
import { ModulesEditor } from '../../ModulesEditor';
import { ADD_COPY as C, ADDON, ROW } from '../add-copy';

const api = vi.hoisted(() => ({ lessonToolsAction: vi.fn() }));
vi.mock('../../../_tool/tools-action', () => api);
vi.mock('../../../_library/pick/actions', () => ({ findItemsAction: vi.fn() }));
vi.mock('../../../_cover/defaults', () => ({
  DEFAULT_PICTURES: [{ name: 'desk-forest', src: '/one.webp', shows: 'One' }],
}));

const QUIZ: LessonAddon = {
  toolId: '44444444-4444-4444-8444-444444444403',
  name: 'Made-up quiz',
  maker: 'Example Learning',
  icon: 'data:image/png;base64,AAAA',
};
const LAB = { ...QUIZ, toolId: '44444444-4444-4444-8444-444444444404', name: 'Made-up lab' };
const HAND = { id: '44444444-4444-4444-8444-444444444405', name: 'Added by hand' };
const LINK = 'https://quiz.example.org/prices';
const packages = { note: null, ready: vi.fn(), take: vi.fn(), read: vi.fn(), refresh: vi.fn() };
let latest: Draft = [];

function Held({ addons }: { addons: readonly LessonAddon[] }) {
  const [draft, setDraft] = useState(FIRST_DRAFT);
  latest = draft;
  const apply = (change: Parameters<typeof applyChange>[1]) =>
    setDraft((now) => applyChange(now, change));
  return (
    <LessonAddons addons={addons}>
      <ModulesEditor draft={draft} apply={apply} packages={packages} busy={false} />
    </LessonAddons>
  );
}

const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const card = ({ name, maker }: LessonAddon) => `${name} ${ADDON.by(maker)}`;
const lessons = () => latest.flatMap(({ items }) => items);
const toolOf = ({ toolId, name }: LessonAddon) => ({ id: toolId, name });
const toolsAre = (...tools: object[]) =>
  api.lessonToolsAction.mockResolvedValue({ kind: 'list', tools });

async function open(addons: readonly LessonAddon[] = [QUIZ, LAB]): Promise<void> {
  renderInTheme(<Held addons={addons} />);
  await press(EDITOR_COPY.addItemTo('Module 1'));
}

beforeEach(() => {
  vi.resetAllMocks();
  toolsAre(HAND, toolOf(QUIZ), toolOf(LAB));
});
afterEach(cleanup);

it('has a card of its own, and its lesson opens its tool without asking which', async () => {
  await open();
  await press(card(QUIZ));
  expect(screen.getByRole('dialog', { name: ADDON.title(QUIZ.name) })).toBeTruthy();
  expect(await screen.findByText(ADDON.madeBy(QUIZ.maker))).toBeTruthy();
  expect(screen.queryByRole('combobox', { name: T.tool })).toBeNull();
  await press(ADDON.add);
  expect(lessons()).toMatchObject([
    { title: QUIZ.name, content: { kind: 'lti', toolId: QUIZ.toolId } },
  ]);
  const row = document.querySelector('[data-item]');
  expect(row?.querySelector('img')?.getAttribute('src')).toBe(QUIZ.icon);
  expect(row?.textContent).not.toContain(ROW.tool);
});

it('never gives one add-on the link of another', async () => {
  await open();
  await press(card(QUIZ));
  const link = await screen.findByRole('textbox', { name: T.link });
  fireEvent.change(link, { target: { value: LINK } });
  await press(C.back);
  await press(card(LAB));
  const next = await screen.findByRole<HTMLInputElement>('textbox', { name: T.link });
  expect(next.value).toBe('');
  await press(ADDON.add);
  expect(lessons()).toMatchObject([{ content: { toolId: LAB.toolId } }]);
  expect(JSON.stringify(lessons())).not.toContain(LINK);
});

it('has no card while it is stopped, and says so when that happened meanwhile', async () => {
  toolsAre({ ...toolOf(QUIZ), isStopped: true });
  await open([QUIZ, { ...LAB, isStopped: true }]);
  expect(screen.queryByRole('button', { name: card(LAB) })).toBeNull();
  await press(card(QUIZ));
  expect(await screen.findByText(ADDON.isStopped)).toBeTruthy();
});

it('says that one was removed meanwhile', async () => {
  toolsAre(HAND);
  await open();
  await press(card(QUIZ));
  expect(await screen.findByText(ADDON.isGone)).toBeTruthy();
  expect(screen.queryByText(HAND.name)).toBeNull();
});
