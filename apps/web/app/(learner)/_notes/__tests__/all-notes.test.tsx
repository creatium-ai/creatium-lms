import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../test/learning';
import { learnerNote } from '../../../../test/notes';
import { renderInTheme } from '../../../../test/render';
import { AllNotes } from '../AllNotes';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);

const open = { id: COURSE_ID, title: 'Café work', isOpen: true };
const NOTES = [
  learnerNote({
    id: '1',
    text: 'Warm the cups',
    course: open,
    lesson: { id: 'l1', title: 'Coffee' },
  }),
  learnerNote({ id: '2', text: 'Lesson now hidden', course: open, lesson: null }),
  learnerNote({
    id: '3',
    text: 'Ended',
    course: { id: 'ended', title: 'Old course', isOpen: false },
    lesson: { id: 'l2', title: 'Old lesson' },
  }),
  learnerNote({ id: '4', text: 'Taken off this one', course: null, lesson: null }),
];

afterEach(cleanup);

it('has the notes by course, with a way in only where the course is open', () => {
  renderInTheme(<AllNotes first={NOTES} />);
  const names = screen.getAllByRole('heading', { level: 2 }).map(({ textContent }) => textContent);
  expect(names).toEqual(['Café work', 'Old course', 'Other notes']);
  const ways = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
  expect(ways).toEqual(['/courses', `/courses/${COURSE_ID}`, `/courses/${COURSE_ID}/items/l1`]);
  expect(screen.getByText('Lesson now hidden')).toBeTruthy();
  expect(screen.getAllByText('At 1:23')).toHaveLength(4);
});

it('searches here, and sends the words nowhere', () => {
  const sent = vi.spyOn(globalThis, 'fetch');
  renderInTheme(<AllNotes first={NOTES} />);
  const search = screen.getByPlaceholderText('Search my notes');
  fireEvent.change(search, { target: { value: 'cups' } });
  expect(screen.getByText('Warm the cups')).toBeTruthy();
  expect(screen.queryByText('Ended')).toBeNull();
  fireEvent.change(search, { target: { value: 'nobody wrote this' } });
  expect(screen.getByText('No note has these words.')).toBeTruthy();
  expect(sent).not.toHaveBeenCalled();
  sent.mockRestore();
});

it('says what to do while there is none', () => {
  renderInTheme(<AllNotes first={[]} />);
  expect(screen.getByText(/^No notes yet\./)).toBeTruthy();
  expect(screen.queryByPlaceholderText('Search my notes')).toBeNull();
});
