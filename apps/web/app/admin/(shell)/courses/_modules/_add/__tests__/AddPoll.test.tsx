import { cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { anItem, moduleId } from '../../../../../../../test/modules';
import { aPoll, CALLS, LIST } from '../../../../../../../test/poll';
import { renderInTheme } from '../../../../../../../test/render';
import { applyChange } from '../../changes';
import { draftOf, FIRST_DRAFT, savedOf, type Draft } from '../../draft';
import { EDITOR_COPY } from '../../editor-copy';
import { ModulesEditor } from '../../ModulesEditor';
import { POLL_COPY as C } from '../../poll-copy';
import { ADD_POLL, TILE } from '../add-copy';

vi.mock('../../../_library/pick/actions', () => ({ findItemsAction: vi.fn() }));
vi.mock('../../../_cover/defaults', () => ({ DEFAULT_PICTURES: [] }));

const packages = { note: null, ready: vi.fn(), take: vi.fn(), read: vi.fn(), refresh: vi.fn() };
let latest: Draft = [];

function Held({ start }: { start: Draft }) {
  const [draft, setDraft] = useState(start);
  latest = draft;
  const apply = (change: Parameters<typeof applyChange>[1]) =>
    setDraft((now) => applyChange(now, change));
  return (
    <ModulesEditor draft={draft} stored={start} apply={apply} packages={packages} busy={false} />
  );
}

const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const box = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });
const type = (name: string, value: string) => fireEvent.change(box(name), { target: { value } });
const sent = (from: Draft) =>
  savedOf(latest, from).flatMap(({ items }) => items.map(({ content }) => content));

const answered = (isAnswered: boolean) =>
  draftOf({
    modules: [
      {
        id: moduleId(1),
        title: 'One',
        items: [
          anItem(1, 'Your say', {
            content: aPoll(),
            started: true,
            ...(isAnswered && { answered: true }),
          }),
        ],
      },
    ],
  });
async function change(start: Draft) {
  renderInTheme(<Held start={start} />);
  await press(EDITOR_COPY.itemActions('Your say'));
  await userEvent.click(screen.getByRole('menuitem', { name: EDITOR_COPY.change }));
}

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it('adds a poll with its answers, anonymous unless the author says otherwise', async () => {
  renderInTheme(<Held start={FIRST_DRAFT} />);
  await press(EDITOR_COPY.addItemTo('Module 1'));
  await press(`${TILE.poll.name} ${TILE.poll.format}`);
  type(C.question, 'What helps?');
  type(C.answer(1), 'Practice');
  type(C.answer(2), 'A checklist');
  await press(C.addAnswer);
  type(C.answer(3), 'A coach');
  expect(screen.getByText(C.anonymous)).toBeTruthy();
  await userEvent.click(screen.getByRole('switch', { name: C.many }));
  await press(ADD_POLL);
  const id = expect.any(String);
  expect(sent(FIRST_DRAFT)).toEqual([
    {
      kind: 'poll',
      question: 'What helps?',
      options: ['Practice', 'A checklist', 'A coach'].map((text) => ({ id, text })),
      many: true,
      showResults: 'after_answer',
      withNames: false,
    },
  ]);
  // The next one starts empty.
  expect(box(C.question).value).toBe('');
});

it('lets every part be changed while nobody answered', async () => {
  await change(answered(false));
  expect(box(C.answer(1)).disabled).toBe(false);
  expect(screen.queryByText(C.fixed)).toBeNull();
});

it('fixes the answers and the names once somebody answered, and takes another answer', async () => {
  const start = answered(true);
  await change(start);
  expect([box(C.answer(1)).disabled, box(C.answer(2)).disabled]).toEqual([true, true]);
  expect(screen.getByRole<HTMLInputElement>('switch', { name: C.withNames })).toHaveProperty(
    'disabled',
    true,
  );
  expect(screen.getByText(C.fixed)).toBeTruthy();
  await press(C.addAnswer);
  expect(screen.queryByRole('button', { name: C.remove(1) })).toBeNull();
  expect(screen.getByRole('button', { name: C.remove(3) })).toBeTruthy();
  type(C.answer(3), 'A coach');
  await press(EDITOR_COPY.save);
  expect(sent(start)).toMatchObject([{ options: [CALLS, LIST, { text: 'A coach' }] }]);
});
