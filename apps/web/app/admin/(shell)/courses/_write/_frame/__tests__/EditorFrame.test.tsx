import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import PageWriter from '../../PageWriter';
import { ADD_NAMES } from '../../add-choices';
import type { Packing } from '../../packing';
import { WRITE_COPY as C } from '../../write-copy';

const ONE = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const calls = vi.hoisted(() => ({ read: vi.fn(), save: vi.fn(), add: vi.fn() }));
vi.mock('../../pages-client', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../pages-client')),
  PAGE_CALLS: calls,
}));
const text = (value: string) => [{ type: 'text', text: value }];
const doc = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 2 }, content: text('A first heading') },
    { type: 'paragraph', content: text('Keep these words.') },
    { type: 'heading', attrs: { level: 3 }, content: text('A second heading') },
  ],
};
const button = (name: string) => screen.getByRole('button', { name });
/** The chapters have a status of their own, for a picture on its way. */
const saveNote = () => screen.getAllByRole('status').find((status) => !status.closest('fieldset'));
const choose = async (menu: string, command: string) => {
  await userEvent.click(button(menu));
  await userEvent.click(await screen.findByRole('menuitem', { name: command }));
};

async function show(pageId: string | null = ONE, isCopy = false, packing?: Packing) {
  const onWritten = vi.fn();
  const onClose = vi.fn();
  renderInTheme(
    <PageWriter
      title="Before"
      pageId={pageId}
      isCopy={isCopy}
      packing={packing}
      onWritten={onWritten}
      onClose={onClose}
      onLeave={vi.fn()}
    />,
  );
  const body = await screen.findByRole('textbox', { name: C.body });
  return { body, onWritten, onClose };
}

beforeEach(() => {
  vi.resetAllMocks();
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  document.elementFromPoint = () => null;
  calls.read.mockResolvedValue({ ok: true, data: { id: ONE, revision: 1, doc } });
  calls.save.mockResolvedValue({ ok: true, data: { id: ONE, revision: 2 } });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Give the toolbar room for just Add and More in jsdom.
function narrowToolbar() {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.getAttribute('role') === 'toolbar') {
      return new DOMRect(0, 0, 100, 44);
    }
    return this.dataset.group ? new DOMRect(0, 0, 50, 44) : new DOMRect();
  });
}

describe('lesson editor frame', () => {
  it('keeps More usable across formatting and editor focus until an outside press', async () => {
    narrowToolbar();
    const { body } = await show();
    body.focus();
    await userEvent.keyboard('{Control>}a{/Control}');
    const more = button(C.more);
    await userEvent.click(more);
    const extra = within(screen.getByRole('group', { name: C.more }));
    const size = extra.getByRole('combobox', { name: C.wordSize });
    await userEvent.selectOptions(size, 'large');
    await waitFor(() => expect(document.activeElement).toBe(body));
    expect(size).toHaveProperty('value', 'large');
    await userEvent.click(extra.getByRole('button', { name: 'Increase text size' }));
    expect(size).toHaveProperty('value', 'huge');
    for (const level of ['1', '2']) {
      await userEvent.click(extra.getByRole('button', { name: C.indent }));
      expect(body.querySelector('h2')?.dataset.indent).toBe(level);
      expect(extra.getByText('9 of 9 words')).toBeTruthy();
      expect(more.getAttribute('aria-expanded')).toBe('true');
    }
    await userEvent.click(screen.getByRole('textbox', { name: C.title }));
    expect(more.getAttribute('aria-expanded')).toBe('false');
  });

  it('closes More for the picture picker', async () => {
    narrowToolbar();
    await show();
    const picker = document.querySelector<HTMLInputElement>('input[type=file]')!;
    const pick = vi.spyOn(picker, 'click');
    const more = button(C.more);
    await userEvent.click(more);
    await userEvent.click(button(C.picture));
    expect(pick).toHaveBeenCalledOnce();
    expect(more.getAttribute('aria-expanded')).toBe('false');
  });

  it.each([C.symbol, C.color, C.highlight])(
    'tabs from More into %s after opening it by keyboard',
    async (name) => {
      narrowToolbar();
      await show();
      const more = button(C.more);
      await userEvent.click(more);
      const extra = within(screen.getByRole('group', { name: C.more }));
      extra.getByRole('button', { name }).focus();
      await userEvent.keyboard('{Enter}');
      expect(more.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(more);
      const panel = screen.getByRole('group', { name });
      await userEvent.tab();
      expect(document.activeElement).toBe(within(panel).getAllByRole('button')[0]);
    },
  );

  it.each([false, true])(
    'reveals and focuses the narrow outline with reduced motion set to %s',
    async (reduced) => {
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query === '(prefers-reduced-motion: reduce)' && reduced,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }));
      await show();
      const dialog = screen.getByRole('dialog', { name: C.screen });
      dialog.scrollTo = vi.fn();
      await choose('View', 'Show outline');
      const outline = screen.getByRole('navigation', { name: 'Lesson outline' });
      expect(document.activeElement).toBe(outline);
      expect(dialog.scrollTo).toHaveBeenCalledWith({
        top: 0,
        behavior: reduced ? 'instant' : 'smooth',
      });
      expect(calls.save).not.toHaveBeenCalled();
    },
  );

  it('checks a page from Tools and returns to writing with Escape', async () => {
    const { body } = await show();
    await choose('Tools', 'Check accessibility');
    expect(screen.getByText('No issues found.')).toBeTruthy();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByText('No issues found.')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(body));
    expect(calls.save).not.toHaveBeenCalled();
  });

  it('shows Saved on a loaded page without writing it again', async () => {
    await show();
    expect(saveNote()?.textContent).toBe('Saved');
    expect(calls.save).not.toHaveBeenCalled();
    await userEvent.type(screen.getByRole('textbox', { name: C.title }), ' more');
    expect(saveNote()?.textContent).toBe('');
  });

  it.each([
    ['new', null, false],
    ['copied', ONE, true],
  ] as const)('does not announce an unsaved %s page as saved', async (_, id, copy) => {
    await show(id, copy);
    expect(saveNote()?.textContent).toBe('');
  });

  it('closes a menu with Escape and returns focus to its button', async () => {
    await show();
    const insert = button('Insert');
    await userEvent.click(insert);
    await screen.findByRole('menu');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(document.activeElement).toBe(insert);
  });
  it('opens the lesson menus by default with exactly one title', async () => {
    await show();
    const menus = screen.getByRole('navigation', { name: 'Lesson menus' });
    expect(
      within(menus)
        .getAllByRole('button')
        .map((entry) => entry.textContent),
    ).toEqual(['File', 'Edit', 'View', 'Insert', 'Format', 'Tools']);
    expect(screen.getAllByRole('textbox', { name: C.title })).toHaveLength(1);
  });

  it('keeps every add choice in Insert, in order, and also offers Link', async () => {
    await show(ONE, false, { has: false, ask: () => null });
    await userEvent.click(button('Insert'));
    const menu = await screen.findByRole('menu');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual([C.link, ...ADD_NAMES.map((name) => C[name])]);
  });

  it('closes More with Escape and returns focus without editing the page', async () => {
    await show();
    const more = button(C.more);
    await userEvent.click(more);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    const extra = screen.getByRole('group', { name: C.more });
    within(extra).getByRole('button', { name: C.strike }).focus();
    await userEvent.keyboard('{Escape}');
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(more);
    expect(calls.save).not.toHaveBeenCalled();
  });

  it('keeps one title, preserves the page body and uses the same Done action', async () => {
    const { body, onWritten, onClose } = await show();
    const title = screen.getByRole('textbox', { name: C.title });
    await choose('File', 'Rename lesson');
    expect(document.activeElement).toBe(title);
    await userEvent.clear(title);
    await userEvent.type(title, 'After{Enter}');
    await waitFor(() => expect(document.activeElement).toBe(body));
    expect(body.textContent).toContain('Keep these words.');
    await userEvent.click(button(C.done));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onWritten).toHaveBeenCalledWith({ title: 'After', pageId: ONE });
  });

  it('zooms the lesson without changing its contents or saving', async () => {
    const { body } = await show();
    await choose('View', 'Zoom in');
    expect(
      body.closest<HTMLElement>('[style*="--sheet-zoom"]')?.style.getPropertyValue('--sheet-zoom'),
    ).toBe('1.1');
    await choose('View', 'Reset zoom');
    expect(
      body.closest<HTMLElement>('[style*="--sheet-zoom"]')?.style.getPropertyValue('--sheet-zoom'),
    ).toBe('1');
    expect(body.textContent).toContain('Keep these words.');
    expect(calls.save).not.toHaveBeenCalled();
  });

  it('keeps what is beside the page below the bar when finding words makes that taller', async () => {
    const told: (() => void)[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly tell: () => void) {}
        observe({ tagName }: Element) {
          if (tagName === 'HEADER') {
            told.push(this.tell);
          }
        }
        disconnect() {}
      },
    );
    await show();
    await choose('View', 'Show outline');
    const beside = [
      screen.getByRole('navigation', { name: 'Lesson outline' }),
      screen.getByRole('group', { name: 'Chapters' }),
    ];
    const bar = screen.getByRole('dialog', { name: C.screen }).querySelector('header')!;
    const tall = (height: number) => {
      Object.defineProperty(bar, 'offsetHeight', { configurable: true, value: height });
      told.forEach((tell) => tell());
      return beside.map((panel) => panel.style.getPropertyValue('--below-bar'));
    };
    expect(tall(112)).toEqual(['152px', '152px']);
    expect(tall(213)).toEqual(['221px', '221px']);
    expect(tall(112)).toEqual(['152px', '152px']);
  });

  it('opens and closes a live outline without writing content', async () => {
    await show();
    await choose('View', 'Show outline');
    const outline = screen.getByRole('navigation', { name: 'Lesson outline' });
    expect(within(outline).getByRole('button', { name: 'A first heading' })).toBeTruthy();
    await userEvent.click(within(outline).getByRole('button', { name: 'A second heading' }));
    await userEvent.click(button('Hide outline'));
    expect(screen.queryByRole('navigation', { name: 'Lesson outline' })).toBeNull();
    expect(calls.save).not.toHaveBeenCalled();
  });

  it('reuses insert and search controls with no changes until the author acts', async () => {
    const { body } = await show();
    await choose('Insert', C.embed);
    expect(screen.getByRole('textbox', { name: C.embedAddress })).toBeTruthy();
    await choose('Edit', C.find);
    expect(screen.getByRole('textbox', { name: C.find })).toBeTruthy();
    expect(body.textContent).toContain('Keep these words.');
    expect(calls.save).not.toHaveBeenCalled();
  });
});

it.each([undefined, { has: true, ask: () => null }])(
  'omits package insertion when unavailable or already placed',
  async (packing) => {
    await show(ONE, false, packing);
    await userEvent.click(button('Insert'));
    const menu = await screen.findByRole('menu');
    expect(within(menu).queryByRole('menuitem', { name: C.package })).toBeNull();
  },
);

it('shows the package dialog in the frame and surfaces a refusal instead of Saved', async () => {
  await show(ONE, false, {
    has: false,
    ask: ({ onRefused, onClose }) => (
      <button
        type="button"
        onClick={() => {
          onRefused();
          onClose();
        }}
      >
        Refuse sample package
      </button>
    ),
  });
  await choose('Insert', C.package);
  await userEvent.click(await screen.findByRole('button', { name: 'Refuse sample package' }));
  await screen.findByText(C.packageRefused);
  expect(screen.queryByText('Saved')).toBeNull();
});
