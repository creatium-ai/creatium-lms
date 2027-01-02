import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import {
  answer,
  body,
  button,
  choose,
  doc,
  entry,
  id,
  now,
  open,
  press,
  restore,
  send,
  show,
  versions,
} from './history-setup';

it('checks an unanswered restore before Done can close the editor', async () => {
  const { onClose } = await show();
  await choose();
  answer({}, 503);
  answer({}, 503);
  press(restore);
  await screen.findByText(/could not be restored/);
  press('Back to editing');
  await body();
  expect(screen.queryByText('Saved')).toBeNull();
  answer({}, 503);
  press('Done');
  await screen.findByText('Leave without saving');
  expect(onClose).not.toHaveBeenCalled();
  answer({ id, revision: 4, doc: doc('Earlier words') });
  press('Done');
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect((await body()).textContent).toBe('Earlier words');
  expect(send.mock.calls.slice(-2).map(([, init]) => init?.method)).toEqual(['GET', 'GET']);
});

it.each([
  ['Footnote', 'What the footnote says'],
  ['Equation', 'Equation in LaTeX'],
])('keeps unfinished %s input when visiting history', async (panel, name) => {
  await show();
  press('Insert');
  fireEvent.click(await screen.findByRole('menuitem', { name: panel }));
  fireEvent.change(screen.getByRole('textbox', { name }), { target: { value: 'x + 1' } });
  answer(versions);
  await open();
  await screen.findByText('Mina');
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(document.activeElement).toBe(button(now));
  press('Back to editing');
  expect(await screen.findByRole('textbox', { name })).toHaveProperty('value', 'x + 1');
  expect(document.activeElement).toBe(button('File'));
});

it('disables history until the first save, then shows the newly saved page', async () => {
  const { write } = await show(false, null);
  press('File');
  expect((await entry()).getAttribute('aria-disabled')).toBe('true');
  fireEvent.keyDown(await entry(), { key: 'Escape' });
  answer({ id, revision: 1 });
  write();
  await screen.findByText('Saved', {}, { timeout: 4000 });
  answer({ versions: [] });
  await open();
  await screen.findByText(
    'No earlier versions yet. They appear here as you and your colleagues write.',
  );
  expect(screen.getByText('Just typed')).toBeTruthy();
});

it('stays in the editor with its save note if keeping the page fails', async () => {
  const { write } = await show();
  press('File');
  const history = await entry();
  answer({ error: { code: 'page_changed' } }, 409);
  write();
  fireEvent.click(history);
  await screen.findByText('Someone else changed this page.');
  expect((await body()).textContent).toBe('Just typed');
  expect(send.mock.calls.some(([url]) => String(url).endsWith('/versions'))).toBe(false);
  // Discard the refused edit so leaving does not retry it during the next test.
  answer({ id, revision: 4, doc: doc('Their words') });
  press('Show theirs');
  await screen.findByText('Their words');
});

it('focuses Now, orders the buttons, announces choices and returns to File on Escape', async () => {
  await show();
  answer(versions);
  await open();
  await screen.findByText('Mina');
  const nav = screen.getByRole('navigation', { name: 'Version history' });
  const rows = within(nav).getAllByRole('button');
  expect(rows).toEqual([button(now), button(/Mina/), button(/Unknown author/)]);
  expect(document.activeElement).toBe(rows[0]);
  expect(button(restore)).toHaveProperty('disabled', true);
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.queryByRole('toolbar')).toBeNull();
  answer({ doc: doc('First') });
  fireEvent.keyDown(button(now), { key: 'ArrowDown' });
  await screen.findByText('First');
  expect(document.activeElement).toBe(rows[1]);
  expect(rows[1]?.getAttribute('aria-current')).toBe('true');
  expect(screen.getByRole('status').textContent).toContain('24 Dec');
  fireEvent.keyDown(button(/Mina/), { key: 'ArrowUp' });
  expect(screen.getByText('As written')).toBeTruthy();
  fireEvent.keyDown(button(now), { key: 'Escape' });
  await body();
  expect(document.activeElement).toBe(button('File'));
});

it('retries the list and a failed version and omits missing pictures and active media', async () => {
  await show();
  answer({}, 503);
  await open();
  await screen.findByText(/The versions could not be loaded/);
  answer(versions);
  press('Try again');
  await screen.findByText('Mina');
  answer({}, 404);
  press(/Mina/);
  await screen.findByRole('alert');
  expect(button(restore)).toHaveProperty('disabled', true);
  const content = [
    ...doc('Earlier').content,
    { type: 'image', attrs: { pictureId: id, alt: 'Mountain' } },
    { type: 'package' },
    { type: 'button', attrs: { label: 'Directions', url: 'https://example.org' } },
    { type: 'video', attrs: { url: 'https://example.org/video' } },
  ];
  answer({ doc: { type: 'doc', content } });
  press('Try again');
  fireEvent.error(await screen.findByRole('img', { name: 'Mountain' }));
  expect(screen.queryByRole('img')).toBeNull();
  expect(document.querySelector('iframe, video')).toBeNull();
  expect(fireEvent.click(screen.getByText('Directions'))).toBe(false);
  expect(screen.getByText('Directions').closest('a')?.tabIndex).toBe(-1);
  expect(screen.getByText('Earlier')).toBeTruthy();
});

it('ignores late answers after another choice and disables restore while loading', async () => {
  await show();
  answer(versions);
  await open();
  await screen.findByText('Mina');
  let reply!: (response: Response) => void;
  send.mockReturnValueOnce(
    new Promise((resolve) => {
      reply = resolve;
    }),
  );
  press(/Mina/);
  expect(button(restore)).toHaveProperty('disabled', true);
  answer({ doc: doc('Chosen') });
  press(/Unknown author/);
  await screen.findByText('Chosen');
  await act(async () => reply(Response.json({ doc: doc('Late') })));
  expect(screen.queryByText('Late')).toBeNull();
  press('Back to editing');
  await waitFor(() => expect(document.activeElement).toBe(button('File')));
});

it('keeps wide columns, zoom and a single print command across history', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(min-width: 1280px)',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const print = vi.fn(() => document.title);
  vi.stubGlobal('print', print);
  await show();
  press('View');
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Zoom in' }));
  const columns = () =>
    document.querySelector<HTMLElement>('[style*="grid-template-columns"]')?.style
      .gridTemplateColumns;
  expect(columns()).toBe('minmax(0,1fr) 897.6px minmax(0,1fr)');
  answer(versions);
  await open();
  const list = await screen.findByRole('navigation', { name: 'Version history' });
  expect(
    list.closest<HTMLElement>('[style*="--sheet-zoom"]')?.style.getPropertyValue('--sheet-zoom'),
  ).toBe('1.1');
  press('Back to editing');
  const editor = await body();
  expect(columns()).toContain('897.6px');
  fireEvent.keyDown(editor, { key: 'p', ctrlKey: true });
  expect(print).toHaveBeenCalledOnce();
  expect(print).toHaveReturnedWith('Climbing');
});
