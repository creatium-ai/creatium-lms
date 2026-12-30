import type { PageBlock } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import PageWriter from '../PageWriter';
import { WRITE_COPY as C } from '../write-copy';

const PAGE = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const calls = vi.hoisted(() => ({ read: vi.fn(), add: vi.fn(), save: vi.fn() }));
vi.mock('../pages-client', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../pages-client')),
  PAGE_CALLS: calls,
}));

const body = () => screen.getByRole('textbox', { name: C.body });
const menu = () => screen.queryByRole('listbox', { name: C.plus });
// The list of text styles in the toolbar has a chosen one too.
const chosen = () =>
  within(screen.getByRole('listbox', { name: C.plus })).getByRole('option', { selected: true });
const line = (text: string): PageBlock => ({
  type: 'paragraph',
  content: [{ type: 'text', text }],
});

/** The writing screen with one line on it, and the cursor in that line. */
async function openWith(text: string) {
  calls.read.mockResolvedValue({
    ok: true,
    data: { id: PAGE, revision: 1, doc: { type: 'doc', content: [line(text)] } },
  });
  const onClose = vi.fn();
  renderInTheme(
    <PageWriter
      title="Kept"
      pageId={PAGE}
      onWritten={vi.fn()}
      onClose={onClose}
      onLeave={vi.fn()}
    />,
  );
  await screen.findByRole('textbox', { name: C.body });
  return onClose;
}
/** What is kept once the screen is closed, or nothing where nothing changed. */
async function kept(onClose: () => void): Promise<unknown[] | undefined> {
  await userEvent.click(screen.getByRole('button', { name: C.done }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  const [, doc] = (calls.save.mock.calls.at(-1) ?? []) as [unknown, { content: unknown[] }?];
  return doc?.content;
}

/** The editor takes the focus in the next frame, and not at once. */
async function frames(): Promise<void> {
  for (let frame = 0; frame < 3; frame += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
}

beforeEach(() => {
  vi.resetAllMocks();
  // The editor asks where its words are on the screen, and this page has no layout.
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  document.elementFromPoint = () => null;
  calls.save.mockResolvedValue({ ok: true, data: { id: PAGE, revision: 2 } });
});
afterEach(cleanup);

describe('the add menu', () => {
  it('opens at a slash, finds by name, and leaves no slash behind', async () => {
    const onClose = await openWith('/di');
    fireEvent.focus(body());
    expect(await screen.findByRole('listbox', { name: C.plus })).toBeTruthy();
    expect(chosen().textContent).toBe(C.line);
    expect(document.getElementById(body().getAttribute('aria-activedescendant') ?? '')).toBe(
      chosen(),
    );
    fireEvent.keyDown(body(), { key: 'Enter' });
    expect(menu()).toBeNull();
    expect(await kept(onClose)).toEqual([{ type: 'horizontalRule' }]);
  });

  it('closes on Escape, and then a slash is only a slash', async () => {
    const onClose = await openWith('/');
    expect(menu()).toBeTruthy();
    fireEvent.keyDown(body(), { key: 'Escape' });
    expect(menu()).toBeNull();
    expect(body().getAttribute('aria-activedescendant')).toBeNull();
    expect(await kept(onClose)).toBeUndefined();
  });

  it('stays away from a slash among words', async () => {
    await openWith('and/or');
    expect(menu()).toBeNull();
  });

  it('is gone through with the arrows from its button in the toolbar', async () => {
    const onClose = await openWith('Said');
    const button = screen.getByRole('button', { name: C.plus });
    await userEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement?.textContent).toBe(C.picture);
    await userEvent.keyboard('{ArrowDown}{ArrowRight}{ArrowRight}{ArrowRight}');
    expect(document.activeElement?.textContent).toBe(C.quote);
    await userEvent.keyboard('{Enter}');
    expect(menu()).toBeNull();
    expect(await kept(onClose)).toEqual([{ type: 'blockquote', content: [line('Said')] }]);
  });

  it('asks for the address of a video, and leaves the focus there', async () => {
    await openWith('Watch');
    await userEvent.click(screen.getByRole('button', { name: C.plus }));
    await userEvent.click(screen.getByRole('option', { name: C.video }));
    await frames();
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: C.videoAddress }));
  });

  it.each([
    'https://example.org/chart',
    '<iframe src="https://example.org/chart" allow="camera"></iframe>',
  ])('adds %s from the toolbar without opening the insert menu', async (pasted) => {
    const onClose = await openWith('Results');
    const button = screen.getByRole('button', { name: C.embed });
    await userEvent.click(button);
    await frames();
    expect(menu()).toBeNull();
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: C.embedAddress }));
    await userEvent.paste(pasted);
    await userEvent.click(screen.getByRole('button', { name: C.add }));
    expect(await kept(onClose)).toContainEqual({
      type: 'embed',
      attrs: { url: 'https://example.org/chart', title: 'example.org' },
    });
  });

  it('keeps only the address of a pasted embed code, with a name', async () => {
    const onClose = await openWith('/em');
    fireEvent.keyDown(body(), { key: 'Enter' });
    await userEvent.click(screen.getByRole('textbox', { name: C.embedAddress }));
    await userEvent.paste(
      '<iframe\nsrc="https://example.org/chart"\nallow="camera" onload="alert(1)"></iframe>',
    );
    await userEvent.click(screen.getByRole('button', { name: C.add }));
    expect(await kept(onClose)).toEqual([
      { type: 'embed', attrs: { url: 'https://example.org/chart', title: 'example.org' } },
    ]);
  });

  it('asks what a button says and where it leads', async () => {
    const onClose = await openWith('/bu');
    fireEvent.keyDown(body(), { key: 'Enter' });
    const field = (name: string) => screen.getByRole('textbox', { name });
    await frames();
    expect(document.activeElement).toBe(field(C.buttonLabel));
    await userEvent.type(field(C.linkAddress), 'example.org/practice');
    await userEvent.click(screen.getByRole('button', { name: C.add }));
    expect(screen.getByRole('alert').textContent).toBe(C.buttonBad);
    await userEvent.type(field(C.buttonLabel), 'Practice');
    await userEvent.click(screen.getByRole('button', { name: C.add }));
    expect(await kept(onClose)).toEqual([
      { type: 'button', attrs: { label: 'Practice', url: 'https://example.org/practice' } },
    ]);
  });

  it('gives a table tools of its own, which Escape goes to', async () => {
    const onClose = await openWith('/ta');
    fireEvent.keyDown(body(), { key: 'Enter' });
    await userEvent.click(await screen.findByRole('button', { name: '3 columns, 3 rows' }));
    const tools = await screen.findByRole('toolbar', { name: C.tableTools });
    fireEvent.keyDown(body(), { key: 'Escape' });
    expect(tools.contains(document.activeElement)).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: C.removeRow }));
    await userEvent.click(screen.getByRole('button', { name: C.addColumn }));
    const [table] = (await kept(onClose)) as [{ content: { content: unknown[] }[] }];
    expect(table.content.map(({ content }) => content.length)).toEqual([4, 4]);
  });
});
