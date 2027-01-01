import type { SavedReport } from '@open-lms/contracts';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../../test/render';
import { deleteReportAction, emailReportAction, saveReportAction } from '../../_actions';
import type { RowsView } from '../../_state/rows';
import { ReportFormScreen } from '../ReportFormScreen';
import { ReportScreen } from '../ReportScreen';
import { ReportsScreen } from '../ReportsScreen';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions', () => ({
  saveReportAction: vi.fn(),
  deleteReportAction: vi.fn(),
  emailReportAction: vi.fn(),
}));
vi.mock('../../../../courses/_actions/actions', () => ({ findAudiencesAction: vi.fn() }));

const ID = '11111111-1111-4111-8111-111111111111';
const TEAM = '22222222-2222-4222-8222-222222222222';
const PATH = '/admin/analytics/reports';
const REPORT: SavedReport = {
  ...{ id: ID, name: 'Who is late', status: 'late', shared: true, mine: true },
  ...{ ownerName: null, updatedAt: '2026-12-30T10:00:00.000Z', revision: 4, canDelete: true },
  ...{ unitId: TEAM, groupId: null, courseId: null },
  ...{ unitName: 'Sales', groupName: null, courseTitle: null },
  fields: ['name', 'course', 'dueAt', 'timeSpentSeconds', 'overdue'],
};
const ROWS: RowsView = {
  kind: 'rows',
  state: { after: null },
  rows: [
    { enrolmentId: 'e1', cells: ['Asha', 'Fire safety', '2026-12-05', '720', 'Yes'] },
    { enrolmentId: 'e2', cells: ['Bo', 'Data privacy', null, null, 'No'] },
  ],
  next: 'c2',
  recovered: false,
};
const EMAIL_ME = 'Email it to me';
const actor = userEvent.setup();
const save = vi.mocked(saveReportAction);
const remove = vi.mocked(deleteReportAction);
const email = vi.mocked(emailReportAction);
const press = (name: string) => actor.click(screen.getByRole('button', { name }));
const open = (more: Partial<SavedReport> = {}, rows: RowsView = ROWS) =>
  renderInTheme(<ReportScreen report={{ ...REPORT, ...more }} rows={rows} />);

beforeEach(() => {
  resetNavigation();
  window.sessionStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
  save.mockReset().mockResolvedValue({ kind: 'saved', report: REPORT });
  email.mockReset().mockResolvedValue({ kind: 'saved', report: REPORT });
  remove.mockReset().mockResolvedValue({ kind: 'deleted' });
});
afterEach(cleanup);

describe('the list of reports', () => {
  it('says whose each is', () => {
    const shared = { ...REPORT, id: TEAM, mine: false, ownerName: 'Asha' };
    const items = [REPORT, { ...REPORT, id: 'x', shared: false }, shared];
    renderInTheme(<ReportsScreen view={{ items, canCreate: true }} />);
    expect(screen.getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      'Who is lateOverdueShared',
      'Who is lateOverdueOnly you',
      'Who is lateOverdueShared by Asha',
    ]);
    expect(screen.getAllByRole('link', { name: 'Who is late' })[0]?.getAttribute('href')).toBe(
      `${PATH}/${ID}`,
    );
  });

  it('offers a new one only to who can have one', () => {
    renderInTheme(<ReportsScreen view={{ items: [], canCreate: false }} />);
    expect(screen.queryByRole('button', { name: 'New report' })).toBeNull();
    cleanup();
    renderInTheme(<ReportsScreen view={{ items: [], canCreate: true }} />);
    expect(screen.getByRole('button', { name: 'New report' })).toBeTruthy();
  });
});

describe('a report', () => {
  it('has the chosen columns, with days and times in words', () => {
    open();
    const [head, first, second] = screen.getAllByRole('row');
    const cells = (row: HTMLElement | undefined, role: string) =>
      within(row as HTMLElement)
        .getAllByRole(role)
        .map((cell) => cell.textContent);
    expect(cells(head, 'columnheader')).toEqual([
      ...['Name', 'Course', 'Due (UTC)', 'Time spent', 'Late'],
    ]);
    expect(first?.textContent).toBe('AshaFire safetyDec 5, 202612 minYes');
    expect(second?.textContent).toBe('BoData privacyNoneNoneNo');
    expect(screen.getByText('Overdue, Sales, every course')).toBeTruthy();
  });

  it('has every column on a phone too, each on a line of its own', () => {
    open();
    const list = screen.getByRole('list', { name: 'Who is late', hidden: true });
    const [first, second] = within(list).getAllByRole('listitem', { hidden: true });
    expect(first?.textContent).toBe(
      'AshaCourse: Fire safetyDue (UTC): Dec 5, 2026Time spent: 12 minLate: Yes',
    );
    expect(second?.textContent).toContain('Time spent: None');
  });

  it('can be taken as a file by everyone, and changed by its owner alone', () => {
    open({ mine: false, canDelete: false });
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('says so when its team is gone', () => {
    open({ unitName: null }, { ...ROWS, rows: [], next: null } as RowsView);
    expect(screen.getByText(/is gone, or you cannot see it/)).toBeTruthy();
    expect(screen.getByText('Nobody is in this report now')).toBeTruthy();
  });

  it('comes by email as often as the person chooses, if they can get any', async () => {
    open();
    expect(screen.queryByRole('combobox', { name: EMAIL_ME })).toBeNull();
    cleanup();
    open({ mine: false, canDelete: false, emailEvery: null });
    const choose = async (name: string) => {
      await actor.click(screen.getByRole('combobox', { name: EMAIL_ME }));
      await actor.click(screen.getByRole('option', { name }));
    };
    await choose('Every Monday');
    expect(email).toHaveBeenCalledWith(ID, 'week');
    // Once to see, and once in the region that is read out.
    expect(screen.getAllByText('Saved. You get it by email from the next one on.')).toHaveLength(2);
    email.mockResolvedValue({ kind: 'refused', reason: 'full_emails', requestId: null });
    await choose('On the 1st of each month');
    expect(screen.getByRole('alert').textContent).toMatch(/up to 10 reports by email/);
  });

  it('offers to widen emails that cover fewer people than the page', async () => {
    open({ emailEvery: 'week' });
    expect(screen.queryByRole('button', { name: 'Include everyone' })).toBeNull();
    cleanup();
    open({ emailEvery: 'week', emailsFewer: true });
    expect(screen.getByText('These emails cover fewer people than you see here.')).toBeTruthy();
    await press('Include everyone');
    expect(email).toHaveBeenCalledWith(ID, 'week');
  });

  it('is deleted after one question', async () => {
    open();
    await press('Delete');
    expect(remove).not.toHaveBeenCalled();
    const asked = within(screen.getByRole('alertdialog'));
    expect(asked.getByText(/for everyone it is shared with/)).toBeTruthy();
    await actor.click(asked.getByRole('button', { name: 'Delete' }));
    expect(remove).toHaveBeenCalledWith(ID, 4);
    expect(navigation.replace).toHaveBeenCalledWith(PATH);
  });
});

describe('the form of a report', () => {
  const form = (report: SavedReport | null) =>
    renderInTheme(<ReportFormScreen report={report} groups={false} />);
  const box = (name: string) => screen.getByRole('checkbox', { name });
  const nameField = () => screen.getByRole('textbox', { name: 'Name' });

  it('sends nothing without a name or a column', async () => {
    form({ ...REPORT, name: 'x', fields: ['name'] });
    await actor.clear(nameField());
    await actor.click(box('Name'));
    await press('Save');
    expect(screen.getByText('Give it a name.')).toBeTruthy();
    expect(screen.getByText('Choose at least one column.')).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
  });

  it('sends a new one with one key for each try, and opens it', async () => {
    save.mockRejectedValueOnce(new Error('offline'));
    form(null);
    await actor.type(nameField(), 'Overdue');
    await actor.click(box('Score'));
    await actor.click(screen.getByRole('switch', { name: 'Share this report' }));
    await press('Save');
    await press('Save');
    const sent = save.mock.calls.map(([, body]) => body as { key: string });
    expect(sent).toHaveLength(2);
    expect(sent[0]?.key).toBe(sent[1]?.key);
    expect(sent[1]).toEqual({
      ...{ name: 'Overdue', status: 'late', shared: true, key: expect.any(String) },
      ...{ unitId: null, groupId: null, courseId: null },
      fields: ['name', 'team', 'course', 'status', 'dueAt', 'overdue', 'completedAt', 'score'],
    });
    expect(navigation.replace).toHaveBeenCalledWith(`${PATH}/${ID}`);
  });

  it('keeps what was typed when it was changed in another window', async () => {
    save.mockResolvedValue({ kind: 'refused', reason: 'moved', requestId: null });
    form(REPORT);
    await actor.type(nameField(), ' now');
    await press('Save');
    expect(save).toHaveBeenCalledWith(
      ID,
      expect.objectContaining({ name: 'Who is late now', unitId: TEAM, revision: 4 }),
    );
    expect(screen.getByRole('alert').textContent).toMatch(/changed in another window/);
    expect(nameField()).toHaveProperty('value', 'Who is late now');
  });
});
