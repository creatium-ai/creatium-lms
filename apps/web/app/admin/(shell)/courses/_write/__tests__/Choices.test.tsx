import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { bookDoc, chaptersOf, type Chapter, type PageDoc } from '@open-lms/contracts';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { ChapterActions } from '../ChapterActions';
import { NextChoices } from '../Choices';
import { useBook } from '../useBook';

const save = vi.fn<(doc: PageDoc) => void>();
const chapter = (id: string, title: string, ...to: string[]): Chapter => ({
  id,
  title,
  level: 1,
  content: [],
  ...(to.length > 0 && { choices: to.map((one) => ({ label: `To ${one}`, to: one })) }),
});

function Held({ start }: { start: PageDoc }) {
  const { book } = useBook(start, save);
  return (
    <>
      {book.entries.map(({ id }) => (
        <button key={id} type="button" onClick={() => book.select(id)}>
          Open {id}
        </button>
      ))}
      <NextChoices book={book} isClosing={false} />
      <ChapterActions book={book} />
    </>
  );
}
const show = (...chapters: Chapter[]) => renderInTheme(<Held start={bookDoc(chapters)} />);
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const saved = () => chaptersOf(save.mock.lastCall![0]).map(({ choices }) => choices);

afterEach(() => {
  cleanup();
  save.mockReset();
});

it('adds a choice that can be saved at once, and then says what the author wants', async () => {
  show(chapter('a', 'Start'), chapter('b', 'Listen'), chapter('c', 'Argue'));
  expect(screen.getByText('Let learners choose which chapter comes next.')).toBeTruthy();
  await press('Add a choice');
  await press('Add a choice');
  expect(saved()[0]).toEqual([
    { label: 'Listen', to: 'b' },
    { label: 'Argue', to: 'c' },
  ]);
  const second = within(screen.getByRole('group', { name: 'Choice 2' }));
  fireEvent.change(second.getByRole('textbox'), { target: { value: 'Say no' } });
  await userEvent.click(second.getByRole('combobox'));
  await userEvent.click(screen.getByRole('option', { name: 'Listen' }));
  expect(saved()[0]?.[1]).toEqual({ label: 'Say no', to: 'b' });
  await press('Remove choice 1');
  await press('Remove choice 1');
  expect(saved()[0]).toBeUndefined();
});

it('asks for words where a choice has none', () => {
  show(chapter('a', 'Start', 'b'), chapter('b', 'End'));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: ' ' } });
  expect(screen.getByText('Write what learners press.')).toBeTruthy();
});

it('says what a chapter is on the routes', async () => {
  show(chapter('a', 'Start', 'b'), chapter('b', 'End'), chapter('c', 'Alone'));
  expect(screen.queryByText(/ending/)).toBeNull();
  await press('Open b');
  expect(screen.getByText('This is an ending. The lesson is done here.')).toBeTruthy();
  await press('Open c');
  expect(screen.getByText('No choice leads to this chapter yet.')).toBeTruthy();
});

it('warns when no ending can be reached', () => {
  show(chapter('a', 'Start', 'b'), chapter('b', 'Again', 'a'));
  expect(screen.getByText(/No ending can be reached from here/)).toBeTruthy();
});

it('takes the choices away that lead to a deleted chapter', async () => {
  show(chapter('a', 'Start', 'b', 'c'), chapter('b', 'Listen'), chapter('c', 'Argue'));
  await press('Open b');
  await press('Delete chapter');
  await press('Delete');
  expect(saved()).toEqual([[{ label: 'To c', to: 'c' }], undefined]);
});

it('has no choices to offer in a book of one chapter', () => {
  show(chapter('a', 'Start'));
  expect(screen.queryByRole('button', { name: 'Add a choice' })).toBeNull();
});
