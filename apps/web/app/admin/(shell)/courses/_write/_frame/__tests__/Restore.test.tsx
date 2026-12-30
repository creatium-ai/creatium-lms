import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import {
  answer,
  body,
  button,
  choose,
  doc,
  id,
  open,
  page,
  press,
  restore,
  send,
  show,
  version,
} from './history-setup';

const restored = 'Version from Dec 24, 2024, 5:05 PM restored.';
const root = '/admin-api/lesson-pages';
const target = `${root}/${id}/versions/${version.id}/restore`;
const copy = 'cccccccc-0000-4000-8000-000000000000';

it('keeps recent typing, posts once with its revision, rereads and keeps editing that revision', async () => {
  const { write } = await show();
  write();
  answer({ id, revision: 4 });
  await choose();
  expect(send.mock.calls[1]?.[1]?.method).toBe('PUT');
  answer({ id, revision: 5 });
  answer({ id, revision: 5, doc: doc('Reloaded') });
  const action = button(restore);
  fireEvent.click(action);
  fireEvent.click(action);
  expect((await body()).textContent).toBe('Reloaded');
  expect(send.mock.calls.filter(([url]) => url === target)).toEqual([
    [target, expect.objectContaining({ method: 'POST', body: '{"revision":4}' })],
  ]);
  expect(screen.getByText(restored).getAttribute('role')).toBe('status');
  expect(document.activeElement).toBe(button('File'));
  write();
  expect(screen.queryByText(restored)).toBeNull();
  answer({ id, revision: 6 });
  answer({ versions: [] });
  await open();
  await screen.findByText(/No earlier versions/);
  expect(JSON.parse(String(send.mock.calls.at(-2)?.[1]?.body))).toMatchObject({ revision: 5 });
});

it('restores a copy as an ordinary edit without writing to its source', async () => {
  const { onWritten } = await show(true);
  await choose();
  answer({ id: copy, revision: 1 });
  press(restore);
  expect((await body()).textContent).toBe('Earlier words');
  press('Done');
  await waitFor(() => expect(onWritten).toHaveBeenCalledWith({ title: 'Climbing', pageId: copy }));
  expect(send).toHaveBeenLastCalledWith(
    root,
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ doc: doc('Earlier words') }),
    }),
  );
  expect(send.mock.calls.some(([url]) => url === target)).toBe(false);
  expect(await screen.findByText(restored)).toBeTruthy();
});

it('uses ordinary copy-on-write when the page became live', async () => {
  const { onWritten } = await show();
  await choose();
  answer({ error: { code: 'conflict' } }, 409);
  answer({ id: copy, revision: 1 });
  press(restore);
  await body();
  press('Done');
  await waitFor(() => expect(onWritten).toHaveBeenCalledWith({ title: 'Climbing', pageId: copy }));
  expect(await screen.findByText(restored)).toBeTruthy();
});

it('offers Show theirs after a concurrent change', async () => {
  await show();
  await choose();
  answer({ error: { code: 'page_changed' } }, 409);
  answer({ ...page, revision: 4, doc: doc('Newer') });
  press(restore);
  await screen.findByText(/Someone else changed this page/);
  expect(screen.queryByText(restored)).toBeNull();
  answer({ ...page, revision: 4, doc: doc('Newer') });
  press('Show theirs');
  expect((await body()).textContent).toBe('Newer');
});

it('stays on the selection after a lost answer, and retries only on request', async () => {
  await show();
  await choose();
  send.mockRejectedValueOnce(new TypeError('offline'));
  answer(page);
  press(restore);
  await screen.findByText('This version could not be restored. Try again.');
  expect(button(/Mina/).getAttribute('aria-current')).toBe('true');
  answer({ id, revision: 4 });
  send.mockRejectedValueOnce(new TypeError('read lost'));
  press(restore);
  expect((await body()).textContent).toBe('Earlier words');
  expect(send.mock.calls.filter(([url]) => url === target)).toHaveLength(2);
});

it('knows its own restore when the answer was lost, at once or on the next try', async () => {
  await show();
  await choose();
  send.mockRejectedValueOnce(new TypeError('offline'));
  send.mockRejectedValueOnce(new TypeError('still offline'));
  press(restore);
  await screen.findByText('This version could not be restored. Try again.');
  answer({ error: { code: 'page_changed' } }, 409);
  answer({ id, revision: 4, doc: doc('Earlier words') });
  press(restore);
  expect((await body()).textContent).toBe('Earlier words');
  expect(screen.getByText(restored).getAttribute('role')).toBe('status');
});

it('recognizes its restore after both answers were lost and typing resumed', async () => {
  const { write } = await show();
  await choose();
  send.mockRejectedValueOnce(new TypeError('offline'));
  send.mockRejectedValueOnce(new TypeError('still offline'));
  press(restore);
  await screen.findByText('This version could not be restored. Try again.');
  press('Back to editing');
  await body();
  write();
  answer({ error: { code: 'page_changed' } }, 409);
  answer({ id, revision: 4, doc: doc('Earlier words') });
  answer({ id, revision: 5 });
  press('Done');
  await waitFor(() =>
    expect(send.mock.lastCall?.[1]?.body).toBe(
      JSON.stringify({ revision: 4, doc: doc('Just typed') }),
    ),
  );
  expect(screen.queryByText(/Someone else changed this page/)).toBeNull();
});

it('says so when someone saved right after the restore', async () => {
  await show();
  await choose();
  answer({ id, revision: 4 });
  answer({ ...page, revision: 5, doc: doc('Newer') });
  press(restore);
  await screen.findByText(/Someone else changed this page/);
  expect(screen.queryByText(restored)).toBeNull();
});

it('keeps the history of the page it copied, and restores into the same copy', async () => {
  const { write } = await show(true);
  write();
  answer({ id: copy, revision: 1 });
  answer({ versions: [] });
  answer({ versions: [version] });
  send.mockResolvedValue(Response.json(page));
  await open();
  await screen.findByText('Mina');
  expect(screen.queryByText('Last saved with the course')).toBeNull();
  answer({ doc: doc('Earlier words') });
  press(/Mina/);
  await screen.findByText('Earlier words');
  expect(send.mock.calls.some(([url]) => url === `${root}/${id}/versions`)).toBe(true);
  answer({ id: copy, revision: 2 });
  answer({ id: copy, revision: 2, doc: doc('Earlier words') });
  press(restore);
  expect((await body()).textContent).toBe('Earlier words');
  press('Done');
  expect(send).toHaveBeenCalledWith(
    `${root}/${copy}`,
    expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ revision: 1, doc: doc('Earlier words'), keepPrevious: true }),
    }),
  );
});
