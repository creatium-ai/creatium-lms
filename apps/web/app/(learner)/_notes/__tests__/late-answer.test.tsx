import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../test/learning';
import { learnerNote } from '../../../../test/notes';
import { renderInTheme } from '../../../../test/render';
import { LessonNotes } from '../LessonNotes';
import type { EditorProps } from '../use-note-editor';

const fields: EditorProps[] = [];
vi.mock('../NoteEditor', async () => {
  const { useState } = await import('react');
  return {
    // As the real field does, it tells whoever was there when it began.
    NoteEditor: (props: EditorProps) => {
      useState(() => fields.push(props));
      return null;
    },
  };
});
vi.mock('../../_client/notes', () => ({
  readNotes: vi.fn(async () => ({ ok: true, data: { items: [] } })),
}));

afterEach(cleanup);

it('lists a note whose last save is answered after the next field is there', async () => {
  await act(async () => renderInTheme(<LessonNotes courseId={COURSE_ID} />));
  const entry = document.querySelector<HTMLDetailsElement>('[data-notes]');
  await act(async () => {
    entry?.setAttribute('open', '');
    entry?.dispatchEvent(new Event('toggle'));
  });
  const first = fields.at(-1);
  act(() => first?.onKept(learnerNote({ text: 'First words' })));
  expect(screen.queryByText('First words')).toBeNull();
  act(() => first?.onDone());
  expect(screen.getByText('First words')).toBeTruthy();
  act(() => first?.onKept(learnerNote({ text: 'Last words', version: 2 })));
  expect(screen.getByText('Last words')).toBeTruthy();
});
