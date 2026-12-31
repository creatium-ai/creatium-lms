import { bookDoc, type PageDoc } from '@open-lms/contracts';
import type { Editor } from '@tiptap/core';
import { act, screen, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import {
  answer,
  body,
  button,
  doc,
  id,
  open,
  press,
  restore,
  send,
  show,
  versions,
} from './history-setup';

const book = (when: string, second = 'b') =>
  bookDoc([
    { id: 'a', title: when + ' start', level: 1, content: doc(when + ' first').content },
    { id: second, title: when + ' end', level: 2, content: doc(when + ' second').content },
  ]);

async function fromSecond(earlier: PageDoc, copy = false) {
  await show(copy, id, book('Current'));
  press('1.1 Current end');
  expect((await body()).textContent).toBe('Current second');
  answer(versions);
  await open();
  await screen.findByText('Mina');
  expect(screen.getByText('Current first')).toBeTruthy();
  expect(screen.getByText('Current second')).toBeTruthy();
  answer({ doc: earlier });
  press(/Mina/);
}

it('previews both chapters and edits the restored second chapter at the restored revision', async () => {
  const earlier = book('Earlier');
  await fromSecond(earlier);
  await screen.findByText('Earlier first');
  expect(screen.getByText('Earlier second')).toBeTruthy();
  answer({ id, revision: 4 });
  answer({ id, revision: 4, doc: earlier });
  press(restore);
  expect((await body()).textContent).toBe('Earlier second');
  expect(button('1.1 Earlier end').getAttribute('aria-current')).toBe('true');
  const { editor } = (await body()) as HTMLElement & { editor: Editor };
  act(() => void editor.commands.setContent('<p>Edited</p>'));
  answer({ id, revision: 5 });
  press('Done');
  const expected = book('Earlier');
  expected.content.splice(3, 1, ...doc('Edited').content);
  await waitFor(() =>
    expect(JSON.parse(String(send.mock.lastCall?.[1]?.body))).toEqual({
      revision: 4,
      doc: expected,
    }),
  );
  press('1 Earlier start');
  expect((await body()).textContent).toBe('Earlier first');
});

it('keeps the restore announcement and focus when the open chapter disappears', async () => {
  const earlier = book('Earlier', 'c');
  await fromSecond(earlier);
  await screen.findByText('Earlier second');
  answer({ id, revision: 4 });
  answer({ id, revision: 4, doc: earlier });
  press(restore);
  expect((await body()).textContent).toBe('Earlier first');
  expect(document.activeElement).toBe(button('File'));
  expect(screen.getByText(/Version from .* restored\./).getAttribute('role')).toBe('status');
});

it('copies every chapter and opens the first when the selected chapter is absent', async () => {
  const earlier = book('Earlier', 'c');
  await fromSecond(earlier, true);
  await screen.findByText('Earlier second');
  answer({ id: 'cccccccc-0000-4000-8000-000000000000', revision: 1 });
  press(restore);
  expect((await body()).textContent).toBe('Earlier first');
  press('1.1 Earlier end');
  expect((await body()).textContent).toBe('Earlier second');
  press('Done');
  await waitFor(() =>
    expect(send).toHaveBeenLastCalledWith(
      '/admin-api/lesson-pages',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ doc: earlier }) }),
    ),
  );
});

it('explains why a plain version cannot replace a book and leaves the book alone', async () => {
  await fromSecond(doc('Before chapters'));
  await screen.findByText('Before chapters');
  expect(screen.getByRole('alert').textContent).toContain('A plain page cannot replace a book');
  expect(button(restore)).toHaveProperty('disabled', true);
  press(restore);
  press('Back to editing');
  expect((await body()).textContent).toBe('Current second');
  expect(send).toHaveBeenCalledTimes(3);
});
