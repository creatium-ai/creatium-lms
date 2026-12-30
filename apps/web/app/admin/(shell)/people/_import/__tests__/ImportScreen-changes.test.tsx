import type { ImportCheckResponse, ImportResponse, ImportRow } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import * as C from '../../_copy/import';
import { CHANGED_TITLE, COURSES_END, INVITES_END, NO_INVITES } from '../../_copy/import-change';
import { ImportScreen } from '../ImportScreen';
import { refusal, sendCheck, sendImport } from '../send';

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/admin/people/import',
}));
vi.mock('../send', async (original) => ({
  ...(await original<object>()),
  sendCheck: vi.fn(),
  sendImport: vi.fn(),
}));

const row = (line: number, changes: Partial<ImportRow> = {}): ImportRow => ({
  line,
  email: `person${line}@example.org`,
  displayName: '',
  team: '',
  role: '',
  outcome: 'changed',
  ...changes,
});
const RENAMED = row(2, {
  displayName: 'Ada Lovelace',
  changes: [
    { what: 'name', from: ['Ada'], to: ['Ada Lovelace'] },
    { what: 'team', from: [], to: ['Sales'] },
  ],
});
const PROMOTED = row(3, {
  role: 'manager',
  changes: [{ what: 'role', from: [], to: ['manager'] }],
});

function aCheck(rows: ImportRow[], added = 0, refused = 0): ImportCheckResponse {
  return {
    counts: { new: added, changed: rows.length, existing: 0, refused },
    encoding: 'utf-8',
    ignoredColumns: [],
    rows,
    rowsLeftOut: added + refused,
    changesKey: 'the-key',
  };
}

function choose(container: HTMLElement): void {
  const file = new File(['email'], 'team.csv', { type: 'text/csv' });
  // jsdom's File cannot give its bytes.
  file.arrayBuffer = () => Promise.resolve(new TextEncoder().encode('email').buffer);
  const picker = container.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(picker, { target: { files: [file] } });
}

async function checked(check: ImportCheckResponse): Promise<void> {
  vi.mocked(sendCheck).mockResolvedValue({ ok: true, answer: check });
  const { container } = renderInTheme(<ImportScreen />);
  fireEvent.click(box());
  choose(container);
  await screen.findByRole('heading', { name: 'team.csv' });
}
const box = () => screen.getByRole('checkbox', { name: C.UPDATE_LABEL });
const lines = () =>
  within(screen.getByRole('list', { name: CHANGED_TITLE }))
    .getAllByRole('listitem')
    .map((item) => item.textContent);
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const answer = (saved: Partial<ImportResponse>) =>
  vi.mocked(sendImport).mockResolvedValue({
    ok: true,
    answer: { added: 0, changed: 0, existing: 0, skipped: 0, ...saved },
  });

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe('people a file changes', () => {
  it('says of each what it is now and what it becomes, under the name they have', async () => {
    await checked(aCheck([RENAMED, PROMOTED]));
    expect(lines()).toEqual([
      'Line 2Adaperson2@example.orgName: Ada → becomes Ada LovelaceTeam: no team → becomes Sales',
      'Line 3person3@example.orgRole: Learner → becomes Manager',
    ]);
    expect(screen.getAllByText('→')[0]?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByText(NO_INVITES)).toBeTruthy();
  });

  it("says what becomes of the company's own fields, by their names", async () => {
    const ownChanges: ImportRow['ownChanges'] = [
      [0, 'North', 'South'],
      [2, null, 'South'],
    ];
    const check = aCheck([row(2, { changes: [], ownChanges })]);
    await checked({ ...check, ownColumns: ['Site', 'Hours', 'Office'] });
    expect(lines()).toEqual([
      'Line 2person2@example.orgSite: North → becomes SouthOffice: nothing → becomes South',
    ]);
  });

  it('says which own field a line is left out for', async () => {
    const reason = { reason: 'own_taken', reasonField: 'Badge' } as const;
    const refused = row(3, { outcome: 'refused', ...reason });
    const check = aCheck([RENAMED], 0, 1);
    await checked({ ...check, rows: [refused, RENAMED] });
    expect(screen.getByText(`Badge: ${C.REASONS.own_taken}`)).toBeTruthy();
  });

  it.each([
    ['own_not_number', 'such as 1234.5'],
    ['own_not_day', 'as 2026-12-28'],
    ['own_unclear_date', 'as 2026-12-28'],
  ] as const)('says how to write a value that is refused as %s', (reason, how) => {
    expect(C.reasonText({ ...RENAMED, reason, reasonField: 'Hours' })).toContain(how);
  });

  it('tells a screen reader all four counts', async () => {
    await checked(aCheck([RENAMED], 2, 3));
    expect(screen.getByRole('status').textContent).toBe(
      "2 new, 1 to change, 0 unchanged, 3 can't be used",
    );
  });

  it('is off until it is ticked, and a file already held is checked with it as it is then', async () => {
    vi.mocked(sendCheck).mockResolvedValue(refusal('unreachable'));
    const { container } = renderInTheme(<ImportScreen />);
    expect((box() as HTMLInputElement).checked).toBe(false);
    choose(container);
    await screen.findByRole('alert');
    fireEvent.click(box());
    press(C.CHECK_AGAIN);
    await screen.findByRole('alert');
    expect(vi.mocked(sendCheck).mock.calls.map(([, , update]) => update)).toEqual([false, true]);
  });

  it('warns of lost courses only when someone leaves a team', async () => {
    await checked(aCheck([RENAMED]));
    expect(screen.queryByText(COURSES_END)).toBeNull();
    cleanup();
    const changes = [{ what: 'team' as const, from: ['Support'], to: ['Sales'] }];
    await checked(aCheck([row(2, { changes })]));
    expect(screen.getByText(COURSES_END)).toBeTruthy();
    expect(lines()).toEqual(['Line 2person2@example.orgTeam: Support → becomes Sales']);
  });

  it('warns about open invites only when someone gets a role', async () => {
    await checked(aCheck([RENAMED]));
    expect(screen.queryByText(INVITES_END)).toBeNull();
    cleanup();
    await checked(aCheck([PROMOTED]));
    expect(screen.getByText(INVITES_END)).toBeTruthy();
  });

  it.each([
    [aCheck([RENAMED]), 'Change 1 person', { changed: 1 }, '1 person changed'],
    [
      aCheck([RENAMED, PROMOTED], 2, 1),
      'Add 2 people, change 2, leave out 1 line',
      { added: 2, changed: 2, skipped: 1 },
      '2 people added, 2 changed',
    ],
  ])('names what the button does, and then what was done', async (check, label, saved, title) => {
    await checked(check);
    answer(saved);
    press(label);
    expect(await screen.findByRole('heading', { name: title })).toBeTruthy();
    expect(vi.mocked(sendImport).mock.calls[0]?.[2]).toMatchObject({ changesKey: 'the-key' });
    expect(screen.queryByText(C.CHANGED_MEANWHILE)).toBeNull();
  });

  it('says so when fewer were changed than the check showed', async () => {
    await checked(aCheck([RENAMED]));
    answer({ existing: 1 });
    press('Change 1 person');
    await screen.findByRole('heading', { name: 'Nobody was added or changed' });
    expect(screen.getByText(C.CHANGED_MEANWHILE)).toBeTruthy();
  });

  it('asks for a new check when the own fields are others by now', async () => {
    await checked(aCheck([RENAMED]));
    vi.mocked(sendImport).mockResolvedValue(refusal('conflict', ['file.fields_changed']));
    press('Change 1 person');
    expect(await screen.findByText(/was added, renamed or deleted after the check/)).toBeTruthy();
  });

  it('asks for a new check when someone was changed after it', async () => {
    await checked(aCheck([RENAMED]));
    vi.mocked(sendImport).mockResolvedValue(refusal('conflict', ['file.changed_since']));
    press('Change 1 person');
    expect(await screen.findByText(/was changed after the check, so nothing was/)).toBeTruthy();
    press(C.CHECK_AGAIN);
    await screen.findByRole('heading', { name: 'team.csv' });
    expect(sendCheck).toHaveBeenCalledTimes(2);
  });
});
