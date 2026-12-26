import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
import { LibraryScreen } from '../LibraryScreen';
import type { LibraryCard, LibraryView } from '../load';

const { add, change } = vi.hoisted(() => ({ add: vi.fn(), change: vi.fn() }));
vi.mock('../actions', () => ({ addItemAction: add }));
vi.mock('../change/actions', () => ({ changeItemAction: change, archiveItemAction: vi.fn() }));
vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);

const ADDRESS = 'https://learn.example.org/price';
const PAGE: LibraryCard = {
  id: '1',
  title: 'Prices',
  description: null,
  kind: 'link',
  content: { kind: 'link', url: ADDRESS, completionRule: 'on_confirm' },
  thumbnailUrl: null,
  usedInCourses: 2,
  updatedAt: '2026-12-02T10:00:00.000Z',
};
const VIEW: LibraryView = {
  kind: 'rows',
  state: { q: null, type: null, after: null, all: false, archived: false },
  rows: [PAGE],
  next: null,
  recovered: false,
  total: 1,
};

const dialog = () => within(screen.getByRole('dialog'));
const field = (name: RegExp) => dialog().getByRole<HTMLInputElement>('textbox', { name });
const title = () => field(/^Title/);
const fields = () => dialog().getAllByRole<HTMLInputElement>('textbox');
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));

async function openToAdd(kind = 'Web page'): Promise<void> {
  await press('Add to library');
  await userEvent.click(dialog().getByRole('button', { name: kind }));
}

async function fillNew(): Promise<void> {
  await openToAdd();
  await userEvent.type(field(/^Link/), ADDRESS);
  await userEvent.type(title(), 'Talk');
}

async function fillChanged(): Promise<void> {
  await press('Actions for Prices');
  await userEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
  await userEvent.type(title(), ' 2');
}

/** Sends the form from the title, as Enter does, and leaves the answer to the test. */
function startSaving(action: typeof add) {
  const saving = Promise.withResolvers<unknown>();
  action.mockReturnValueOnce(saving.promise);
  title().focus();
  fireEvent.submit(title().closest('form')!);
  return saving;
}

beforeEach(() => {
  // jsdom has no layout, so nothing to scroll.
  Element.prototype.scrollIntoView = vi.fn();
  resetNavigation('/admin/courses/library');
  vi.clearAllMocks();
  window.sessionStorage.clear();
  renderInTheme(<LibraryScreen view={VIEW} />);
});
afterEach(cleanup);

const FORMS = [
  {
    form: 'adding',
    fill: fillNew,
    action: add,
    typed: 'Talk',
    says: 'Adding…',
    saved: { kind: 'added', title: 'Talk' },
    done: 'Talk is in the library.',
  },
  {
    form: 'editing',
    fill: fillChanged,
    action: change,
    typed: 'Prices 2',
    says: 'Saving…',
    saved: { kind: 'changed', title: 'Prices 2' },
    done: 'Prices 2 is saved.',
  },
];

describe.each(FORMS)('$form an item, while it is saved', (one) => {
  const { fill, action, typed, says, saved, done } = one;

  it('takes no letters that would be lost, and closes with what was sent', async () => {
    await fill();
    const saving = startSaving(action);
    await waitFor(() => expect(fields().every((each) => each.readOnly)).toBe(true));
    expect(fields().some((each) => each.disabled)).toBe(false);
    await userEvent.keyboard('xyz');
    expect(title().value).toBe(typed);
    expect(document.activeElement).toBe(title());
    saving.resolve(saved);
    expect(await screen.findByText(done)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens again when it is refused, with the focus and the text where they were', async () => {
    await fill();
    const saving = startSaving(action);
    await userEvent.keyboard('xyz');
    saving.resolve({ kind: 'unreachable' });
    await dialog().findByRole('alert');
    expect(fields().some((each) => each.readOnly)).toBe(false);
    expect(document.activeElement).toBe(title());
    await userEvent.keyboard('!');
    expect(title().value).toBe(`${typed}!`);
  });

  it('takes no pasted embed code either', async () => {
    await fill();
    startSaving(action);
    field(/^Link/).focus();
    await userEvent.paste('<iframe src="https://lessons.example.org/1"></iframe>');
    expect(field(/^Link/).value).toBe(ADDRESS);
  });

  it('tells a screen reader so, and nothing before or after', async () => {
    await fill();
    const status = dialog().getByRole('status');
    expect(status.textContent).toBe('');
    const saving = startSaving(action);
    await waitFor(() => expect(status.textContent).toBe(says));
    saving.resolve({ kind: 'unreachable' });
    await waitFor(() => expect(status.textContent).toBe(''));
  });
});

it.each([
  ['Coach', { ID: 'coach-1' }],
  ['Video', { Minutes: '4', Seconds: '30' }],
])('keeps every field of a %s as it was sent', async (kind, own) => {
  await openToAdd(kind);
  const typed = Object.entries({ Link: ADDRESS, Title: 'Talk', Description: 'Short', ...own });
  for (const [name, value] of typed) {
    await userEvent.type(field(new RegExp(`^${name}`)), value);
  }
  startSaving(add);
  await waitFor(() => expect(add).toHaveBeenCalled());
  for (const [name, value] of typed) {
    await userEvent.type(field(new RegExp(`^${name}`)), '7');
    expect(field(new RegExp(`^${name}`)).value).toBe(value);
  }
  expect(fields()).toHaveLength(typed.length);
});
