import {
  ENTRIES_FULL,
  MAX_SEARCH_LENGTH,
  type CollectionContent,
  type CollectionEntries,
  type CollectionEntry,
} from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ATTEMPT_ID, attemptProgress } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { changed, itemAnswer, ITEMS, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyItem } from '../../../_api/my-outline';
import { addEntry, changeEntry, readEntries, removeEntry } from '../../_client/entries';
import { launchItem, readOutline } from '../../_client/learner-api';
import { ItemView } from '../../_course/ItemView';
import { COLLECTION_COPY as C, TROUBLE, WRONG } from '../copy';

vi.mock('next/navigation', async () => {
  const { navigation: one, navigationMock } = await import('../../../../test/next-navigation');
  return { ...navigationMock, useRouter: () => one };
});
vi.mock('../../_client/learner-api', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_client/learner-api')),
  readOutline: vi.fn(),
  launchItem: vi.fn(),
}));
vi.mock('../../_client/entries', () => ({
  addEntry: vi.fn(),
  changeEntry: vi.fn(),
  readEntries: vi.fn(),
  removeEntry: vi.fn(),
}));

const WORD = '5b0c6f0e-1111-4d0e-9d55-0d0f5f8f6a01';
const LINK = '5b0c6f0e-2222-4d0e-9d55-0d0f5f8f6a02';
const form: CollectionContent = {
  kind: 'collection',
  fields: [
    { id: WORD, label: 'Word', type: 'short_text', required: true },
    { id: LINK, label: 'Read more', type: 'link', required: false },
  ],
  seenBy: 'everyone',
  approval: false,
  entriesNeeded: 2,
};
const AT = '2026-12-14T09:00:00.000Z';
const entry = (word: string, over: Partial<CollectionEntry> = {}): CollectionEntry => ({
  id: crypto.randomUUID(),
  person: 'Ada Example',
  answers: [{ fieldId: WORD, label: 'Word', type: 'short_text', value: word }],
  addedAt: AT,
  changedAt: AT,
  ...over,
});
const list = (items: CollectionEntry[] = [], over: Partial<CollectionEntries> = {}) =>
  ({ ok: true, data: { items, nextCursor: null, counted: 0, ...over } }) as const;
const refused = (code: string, status: number) =>
  ({ ok: false, failure: { code, status, requestId: null } }) as const;

const ASKS = 'Add two words of our trade.';
const course = (attempt: MyItem['attempt'] = null) =>
  changed(outline(), (item) =>
    item.id === ITEMS.pricing
      ? ({
          ...item,
          description: ASKS,
          kind: 'collection',
          completion: { rule: 'on_result' },
          attempt,
        } as MyItem)
      : item,
  );

function opens(content: CollectionContent, completedAt: string | null = null) {
  const begun = attemptProgress({ progress: completedAt ? 1 : 0, completedAt });
  const answer = itemAnswer({ content, attempt: begun } as never);
  vi.mocked(launchItem).mockReset().mockResolvedValue({ ok: true, data: answer });
  vi.mocked(readOutline)
    .mockReset()
    .mockResolvedValue({ ok: true, data: course(begun) });
}
const show = () => {
  const paths = { signInPath: null, signOutPath: null };
  return act(async () => {
    renderInTheme(<ItemView outline={course()} itemId={ITEMS.pricing} paths={paths} />);
  });
};
const write = (label: RegExp, text: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value: text } });
const press = (name: string | RegExp) =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name })));
const sent = () => vi.mocked(addEntry).mock.calls.map(([, body]) => body);

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => new EventTarget());
  resetNavigation('/');
  opens(form);
  vi.mocked(readEntries).mockReset().mockResolvedValue(list());
  vi.mocked(addEntry)
    .mockReset()
    .mockResolvedValue({ ok: true, data: entry('Roadmap', { mine: true }) });
  vi.mocked(changeEntry)
    .mockReset()
    .mockResolvedValue({ ok: true, data: entry('Changed', { mine: true }) });
  vi.mocked(removeEntry).mockReset().mockResolvedValue({ ok: true, data: null });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a collection for a learner', () => {
  it('says how many entries it takes, adds one and reads the list again', async () => {
    await show();
    expect(screen.getByText('0 of 2 entries added')).toBeTruthy();
    // Once, over the form: a phone does not show what stands under a lesson.
    expect(screen.getAllByText(ASKS)).toHaveLength(1);
    expect(screen.getByText(C.none)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'I have finished' })).toBeNull();
    vi.mocked(readEntries).mockResolvedValue(
      list([entry('Roadmap', { mine: true })], { counted: 1 }),
    );
    await press(C.add);
    write(/^Word/, ' Roadmap ');
    write(/^Read more/, 'https://example.test/a');
    await press(C.save);
    expect(addEntry).toHaveBeenCalledWith(ATTEMPT_ID, {
      id: expect.any(String),
      answers: { [WORD]: ' Roadmap ', [LINK]: 'https://example.test/a' },
    });
    expect(screen.getByText('Roadmap')).toBeTruthy();
    expect(screen.getByText('1 of 2 entries added')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: C.add }));
    // How far the course is, is read again.
    expect(readOutline).toHaveBeenCalled();
  });

  it.each([
    [0, true, C.done],
    [1, true, `You added 1 entry. ${C.done}`],
    [2, true, `You added 2 entries. ${C.done}`],
    [2, false, '2 of 2 entries added'],
  ])('goes by the lesson: %i entries, done is %s', async (counted, isDone, words) => {
    opens(form, isDone ? AT : null);
    vi.mocked(readEntries).mockResolvedValue(list([], { counted }));
    await show();
    expect(screen.getByText(words)).toBeTruthy();
    // On a phone, Atlas fills the button of such a sheet and not the next lesson.
    expect(screen.getByRole('article').hasAttribute('data-task')).toBe(!isDone);
  });

  it('says what is wrong beside its field, and sends nothing', async () => {
    await show();
    await press(C.add);
    write(/^Read more/, 'not an address');
    await press(C.save);
    expect(screen.getByText(WRONG.short_text)).toBeTruthy();
    expect(screen.getByText(WRONG.link)).toBeTruthy();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('keeps what is typed, and sends the same id again, when no answer came', async () => {
    vi.mocked(addEntry).mockResolvedValueOnce(refused('offline', 0));
    await show();
    await press(C.add);
    write(/^Word/, 'One');
    await press(C.save);
    expect(screen.getByText(TROUBLE.failed)).toBeTruthy();
    await press(C.save);
    const [first, second] = sent();
    expect(second).toEqual(first);
  });

  it('reads the form again when it changed, and keeps what fits it', async () => {
    vi.mocked(addEntry).mockResolvedValueOnce(refused('conflict', 409));
    await show();
    await press(C.add);
    write(/^Word/, 'One');
    write(/^Read more/, 'https://example.test/a');
    opens({ ...form, fields: form.fields.slice(0, 1) });
    await press(C.save);
    expect(screen.getByText(TROUBLE.changed)).toBeTruthy();
    expect(screen.queryByLabelText(/^Read more/)).toBeNull();
    await press(C.save);
    expect(sent().at(-1)?.answers).toEqual({ [WORD]: 'One' });
  });

  it('keeps what is typed when the entry was removed meanwhile, and adds it as a new one', async () => {
    const mine = entry('Mine', { mine: true });
    vi.mocked(readEntries).mockResolvedValueOnce(list([mine]));
    vi.mocked(changeEntry).mockResolvedValueOnce(refused('not_found', 404));
    await show();
    await press(`${C.change}: Mine`);
    write(/^Word/, 'Better');
    await press(C.save);
    expect(screen.getByText(TROUBLE.gone)).toBeTruthy();
    expect(screen.getByDisplayValue('Better')).toBeTruthy();
    expect(screen.queryByText('Mine')).toBeNull();
    await press(C.save);
    expect(changeEntry).toHaveBeenCalledTimes(1);
    expect(sent()).toEqual([{ id: expect.any(String), answers: { [WORD]: 'Better', [LINK]: '' } }]);
    expect(sent()[0]?.id).not.toBe(mine.id);
  });

  it('says so when somebody has as many entries as they can', async () => {
    const { ok, failure } = refused('conflict', 409);
    const full = { ok, failure: { ...failure, paths: [ENTRIES_FULL] } };
    vi.mocked(addEntry).mockResolvedValueOnce(full);
    await show();
    await press(C.add);
    write(/^Word/, 'One');
    await press(C.save);
    expect(screen.getByText(TROUBLE.full)).toBeTruthy();
    expect(screen.getByDisplayValue('One')).toBeTruthy();
  });

  it('sends that the page said it is private, also when the form is opened meanwhile', async () => {
    opens({ ...form, seenBy: 'authors' });
    vi.mocked(addEntry).mockResolvedValueOnce(refused('conflict', 409));
    await show();
    await press(C.add);
    write(/^Word/, 'One');
    opens(form);
    await press(C.save);
    await press(C.save);
    expect(sent().map(({ seenBy }) => seenBy)).toEqual(['authors', 'authors']);
  });

  it('marks an entry that stays private, and searches for no more than is taken', async () => {
    const mine = entry('Mine', { mine: true, onlyAuthors: true });
    vi.mocked(readEntries).mockResolvedValue(list([mine, entry('Hers')]));
    await show();
    expect(screen.getAllByText(C.private)).toHaveLength(1);
    const search = screen.getByRole('searchbox', { name: C.search }) as HTMLInputElement;
    expect(search.maxLength).toBe(MAX_SEARCH_LENGTH);
  });

  it('shows the name beside an entry, and lets people change only their own', async () => {
    const mine = entry('Mine', { mine: true, waiting: true });
    vi.mocked(readEntries).mockResolvedValue(
      list([mine, entry('Hers'), entry('Theirs', { person: null })]),
    );
    await show();
    const [own, hers, theirs] = ['Mine', 'Hers', 'Theirs'].map((word) =>
      screen.getByText(word).closest('li'),
    );
    expect(within(own!).getByText(C.waiting)).toBeTruthy();
    expect(within(hers!).getByText('Ada Example')).toBeTruthy();
    expect(within(theirs!).getByText(C.noName)).toBeTruthy();
    for (const other of [hers!, theirs!]) {
      expect(within(other).queryByRole('button')).toBeNull();
    }
    await press(`${C.change}: Mine`);
    write(/^Word/, 'Changed');
    await press(C.save);
    expect(changeEntry).toHaveBeenCalledWith(ATTEMPT_ID, mine.id, {
      was: AT,
      answers: { [WORD]: 'Changed', [LINK]: '' },
    });
  });

  it('asks before an entry goes', async () => {
    const mine = entry('Mine', { mine: true });
    vi.mocked(readEntries).mockResolvedValueOnce(list([mine]));
    await show();
    await press(`${C.remove}: Mine`);
    expect(removeEntry).not.toHaveBeenCalled();
    await press(C.remove);
    expect(removeEntry).toHaveBeenCalledWith(ATTEMPT_ID, mine.id);
    expect(screen.queryByText('Mine')).toBeNull();
  });

  it('opens a link plainly, and never one that is not an address', async () => {
    const answer = (value: string) =>
      ({ fieldId: LINK, label: 'Read more', type: 'link', value }) as const;
    vi.mocked(readEntries).mockResolvedValue(
      list([
        entry('A', { answers: [answer('https://example.test/a')] }),
        entry('B', { answers: [answer('javascript:alert(1)')] }),
      ]),
    );
    await show();
    const link = screen.getByRole('link', { name: 'https://example.test/a' });
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(screen.queryByRole('link', { name: /javascript/ })).toBeNull();
  });

  it('adds the next page under the first, and can try again', async () => {
    vi.mocked(readEntries)
      .mockResolvedValueOnce(refused('offline', 0))
      .mockResolvedValueOnce(list([entry('One')], { nextCursor: 'next' }))
      .mockResolvedValueOnce(list([entry('Two')]));
    await show();
    expect(screen.getByText(TROUBLE.unread)).toBeTruthy();
    await press(C.again);
    await press(C.more);
    expect(readEntries).toHaveBeenLastCalledWith(ATTEMPT_ID, { search: '', cursor: 'next' });
    expect(screen.getByText('One')).toBeTruthy();
    expect(screen.getByText('Two')).toBeTruthy();
  });

  const NORTH = { id: crypto.randomUUID(), name: 'North', mine: true as const };
  const SOUTH = { id: crypto.randomUUID(), name: 'South' };
  const SET = crypto.randomUUID();

  it.each([
    ['apart', [NORTH], { ownGroupIn: SET }],
    ['visible', [], { ownGroupIn: SET }],
    ['visible', [NORTH, SOUTH], {}],
  ] as const)('sends what the page said of other groups: %s', async (mode, items, told) => {
    const groups = { mode, setId: SET, items: [...items] };
    vi.mocked(readEntries).mockResolvedValue(list([], { groups }));
    vi.mocked(addEntry).mockResolvedValueOnce(refused('conflict', 409));
    await show();
    await press(C.add);
    write(/^Word/, 'One');
    // The lesson is opened up meanwhile.
    vi.mocked(readEntries).mockResolvedValue(list());
    await press(C.save);
    await press(C.save);
    const body = { id: expect.any(String), answers: { [WORD]: 'One', [LINK]: '' }, ...told };
    expect(sent()).toEqual([body, body]);
  });

  it.each([
    ['apart', [NORTH], 'You add for North. No other group sees it.'],
    ['visible', [NORTH, SOUTH], 'You add for North. The other groups can read it.'],
    ['visible', [], C.noGroup],
  ] as const)('says for which group somebody adds: %s', async (mode, items, words) => {
    vi.mocked(readEntries).mockResolvedValue(
      list([], { groups: { mode, setId: SET, items: [...items] } }),
    );
    await show();
    expect(screen.getByText(words)).toBeTruthy();
    expect(screen.queryAllByRole('combobox', { name: C.group })).toHaveLength(
      items.length > 1 ? 1 : 0,
    );
  });

  it.each([
    ['together', undefined, 1],
    ['visible', { mode: 'visible', setId: SET, items: [NORTH, SOUTH] }, 1],
    // The page says it about everything then.
    ['apart', { mode: 'apart', setId: SET, items: [NORTH] }, 0],
  ] as const)('marks an entry that no other group reads: %s', async (_mode, groups, count) => {
    const items = [entry('Mine', { mine: true, ownGroup: true }), entry('New', { mine: true })];
    vi.mocked(readEntries).mockResolvedValue(
      list(items, groups && { groups: { ...groups, items: [...groups.items] } }),
    );
    await show();
    expect(screen.queryAllByText(C.ownGroup)).toHaveLength(count);
  });

  it('shows the entries of one group, and of all again when that group is gone', async () => {
    const both = { mode: 'visible' as const, setId: SET, items: [NORTH, SOUTH] };
    vi.mocked(readEntries).mockResolvedValue(list([entry('One')], { groups: both }));
    await show();
    await act(async () => void fireEvent.click(screen.getByRole('combobox', { name: C.group })));
    vi.mocked(readEntries)
      .mockResolvedValueOnce(list([], { groups: { mode: 'apart', setId: SET, items: [NORTH] } }))
      .mockResolvedValueOnce(list([entry('Two')]));
    await act(async () => void fireEvent.click(screen.getByRole('option', { name: 'South' })));
    const asked = vi.mocked(readEntries).mock.calls.slice(-2);
    expect(asked.map(([, what]) => what)).toEqual([
      { search: '', group: SOUTH.id },
      { search: '' },
    ]);
    expect(screen.getByText('Two')).toBeTruthy();
  });

  it.each([
    [{ seenBy: 'authors' }, C.onlyAuthors],
    [{ approval: true }, C.approved],
  ] as const)('says who reads it with %o', async (settings, words) => {
    opens({ ...form, ...settings });
    await show();
    expect(screen.getByText(words)).toBeTruthy();
  });
});
