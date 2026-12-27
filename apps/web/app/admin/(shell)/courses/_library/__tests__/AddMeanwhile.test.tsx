import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aLibraryItem } from '../../../../../../test/library';
import { renderInTheme } from '../../../../../../test/render';
import { AddItemDialog } from '../AddItemDialog';

const api = vi.hoisted(() => ({
  addLibraryItem: vi.fn(),
  changeLibraryItem: vi.fn(),
  fetchLibraryItem: vi.fn(),
}));
vi.mock('../../../../../_api/library', () => api);
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
// The real actions, without the server around them.
vi.mock('../actions', async () => ({ addItemAction: (await import('../add-item')).addItem }));
vi.mock('../change/actions', async () => ({
  changeItemAction: (await import('../change/change-item')).changeItem,
}));

const URL = 'https://docs.example.org/pricing';
const theirs = aLibraryItem({
  title: 'Theirs now',
  description: 'Their line.',
  content: { kind: 'link', url: URL, completionRule: 'on_open' },
});
const onAdded = vi.fn();
const dialog = () => within(screen.getByRole('dialog'));
const field = (name: RegExp) => dialog().getByRole<HTMLInputElement>('textbox', { name });
const press = (name: string) => userEvent.click(dialog().getByRole('button', { name }));

/** The first try gets no answer; the second finds the item as someone else has left it. */
async function retried(): Promise<void> {
  api.addLibraryItem
    .mockResolvedValueOnce({ ok: false, kind: 'unavailable', reason: 'network' })
    .mockResolvedValue({ ok: true, data: theirs });
  renderInTheme(
    <AddItemDialog
      kind="link"
      onAdded={onAdded}
      onClose={vi.fn()}
      returnFocus={{ current: null }}
    />,
  );
  await userEvent.type(field(/^Link/), URL);
  await userEvent.type(field(/^Title/), 'Our pricing');
  await press('Add to library');
  await press('Add to library');
}

beforeEach(() => {
  vi.resetAllMocks();
  // jsdom has no layout, so nothing to scroll.
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('an item that someone else changed after the answer to adding it was lost', () => {
  it('does not say it is added: the form keeps what was typed and takes the rest', async () => {
    await retried();

    expect(onAdded).not.toHaveBeenCalled();
    expect(field(/^Title/).value).toBe('Our pricing');
    expect(field(/^Description/).value).toBe('Their line.');
    expect(dialog().getByRole('alert').textContent).toMatch(
      /added before and is not as in your form.*Title \(now: Theirs now\).*save again/,
    );
    expect(dialog().getByRole('alert').textContent).not.toMatch(/someone|somebody|their changes/i);
  });

  it('sends only what was typed, as a change of that item', async () => {
    api.changeLibraryItem.mockResolvedValue({
      ok: true,
      data: { ...theirs, title: 'Our pricing' },
    });
    await retried();
    await press('Save');

    expect(api.changeLibraryItem.mock.calls).toEqual([
      [theirs.id, { title: 'Our pricing', seenUpdatedAt: theirs.updatedAt }],
    ]);
    expect(onAdded).toHaveBeenCalledWith('Our pricing');
  });
});

describe('an item whose words were changed here between two tries', () => {
  const asFirstSent = aLibraryItem({
    title: 'Our pricing',
    description: null,
    content: { kind: 'link', url: URL, completionRule: 'on_confirm' },
  });
  const LATER = 'Our pricing for spring';

  /** The first try arrives without an answer, and the title is changed before the second. */
  async function sentTwice(): Promise<void> {
    api.addLibraryItem
      .mockResolvedValueOnce({ ok: false, kind: 'unavailable', reason: 'network' })
      .mockResolvedValue({ ok: true, data: asFirstSent });
    renderInTheme(
      <AddItemDialog
        kind="link"
        onAdded={onAdded}
        onClose={vi.fn()}
        returnFocus={{ current: null }}
      />,
    );
    await userEvent.type(field(/^Link/), URL);
    await userEvent.type(field(/^Title/), 'Our pricing');
    await press('Add to library');
    await userEvent.type(field(/^Title/), ' for spring');
    await press('Add to library');
  }

  it('saves the words as a change of what the first try added', async () => {
    api.changeLibraryItem.mockResolvedValue({ ok: true, data: { ...asFirstSent, title: LATER } });

    await sentTwice();

    expect(api.changeLibraryItem.mock.calls).toEqual([
      [asFirstSent.id, { title: LATER, seenUpdatedAt: asFirstSent.updatedAt }],
    ]);
    expect(onAdded).toHaveBeenCalledWith(LATER);
  });

  it('shows what is there when it was changed before that save landed', async () => {
    api.changeLibraryItem.mockResolvedValue({ ok: false, kind: 'conflict' });
    api.fetchLibraryItem.mockResolvedValue({ ok: true, data: theirs });

    await sentTwice();

    expect(onAdded).not.toHaveBeenCalled();
    expect(field(/^Title/).value).toBe(LATER);
    expect(dialog().getByRole('alert').textContent).toMatch(/Title \(now: Theirs now\)/);
  });
});
