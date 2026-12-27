import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aLibraryItem } from '../../../../../../test/library';
import { renderInTheme } from '../../../../../../test/render';
import { AddItemDialog } from '../AddItemDialog';

const api = vi.hoisted(() => ({ addLibraryItem: vi.fn(), changeLibraryItem: vi.fn() }));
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
      /changed since you opened it.*Title \(theirs: Theirs now\).*save again/,
    );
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
