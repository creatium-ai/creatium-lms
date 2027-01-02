import type { CompanyPolicy, PolicyPerson } from '@open-lms/contracts';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../../test/render';
import { noLayout, pasteText } from '../../../../../../../test/words-editor';
import type { ShellEntry } from '../../../../../_ui/shell-model';
import { deleteDraftAction, savePolicyAction, stopPolicyAction } from '../../_actions';
import type { PeopleView } from '../../_state/people';
import { PoliciesScreen } from '../PoliciesScreen';
import { PolicyScreen } from '../PolicyScreen';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions', () => ({
  savePolicyAction: vi.fn(),
  deleteDraftAction: vi.fn(),
  stopPolicyAction: vi.fn(),
}));

const save = vi.mocked(savePolicyAction);
const ID = '11111111-1111-4111-8111-111111111111';
const POLICY: CompanyPolicy = {
  ...{ id: ID, title: 'Code of conduct', content: { kind: 'text', text: 'Be kind.' } },
  ...{ mustAccept: true, version: 2, revision: 4, publishedAt: '2026-12-30T10:00:00.000Z' },
  ...{ accepted: 12, people: 40, stoppedAt: null },
};
const DRAFT = { ...POLICY, version: 0, publishedAt: null, accepted: 0 };
const person = (id: number, more: Partial<PolicyPerson>): PolicyPerson => ({
  ...{ id: `22222222-2222-4222-8222-00000000000${id}`, name: null },
  ...{ email: `p${id}@example.test`, acceptedAt: null, acceptedVersion: null },
  ...more,
});
const PEOPLE: PeopleView = {
  kind: 'rows',
  state: { show: null, after: null },
  rows: [
    person(1, { name: 'Asha', acceptedAt: '2026-12-31T08:00:00.000Z', acceptedVersion: 2 }),
    person(2, {}),
  ],
  next: null,
  total: 2,
  recovered: false,
};
const actor = userEvent.setup();
const show = (policy: CompanyPolicy | null, people: PeopleView | null = null) =>
  renderInTheme(<PolicyScreen policy={policy} people={people} />);
const input = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });
const box = () => screen.findByRole('textbox', { name: 'Text' });
const write = async (text: string) => pasteText(await box(), text);
const pageOf = (...content: object[]) => ({
  kind: 'page',
  doc: { type: 'doc', content: [{ type: 'paragraph', content }] },
});
const words = (text: string) => ({ type: 'text', text });
const press = (name: string) => actor.click(screen.getByRole('button', { name }));
const dialog = () => within(screen.getByRole('dialog'));
const publish = () => actor.click(dialog().getByRole('button', { name: 'Publish' }));
const sent = () => save.mock.calls[0]?.[1];

beforeEach(() => {
  resetNavigation();
  noLayout();
  Element.prototype.scrollIntoView = vi.fn();
  save.mockReset().mockResolvedValue({ kind: 'saved', policy: POLICY });
});
afterEach(cleanup);

describe('a new policy', () => {
  it('is not sent before it has a title and words', async () => {
    show(null);
    await box();
    await press('Publish');
    expect(screen.getByText('Give it a title.')).toBeTruthy();
    expect(screen.getByText('Write the policy.')).toBeTruthy();
    // Read out as well: the first wrong field has the focus.
    expect(document.activeElement).toBe(input('Title'));
    await actor.type(input('Title'), 'Rules');
    await press('Publish');
    expect(document.activeElement).toBe(await box());
    await actor.click(screen.getByRole('button', { name: 'A link' }));
    await actor.type(input('Link'), 'http://example.test');
    await press('Save draft');
    expect(screen.getByText(/starts with https/)).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
  });

  it('is published after one question, and opens at its own address', async () => {
    show(null);
    await actor.type(input('Title'), 'Rules');
    await write('Be <b>kind</b>.');
    await press('Publish');
    expect(save).not.toHaveBeenCalled();
    expect(dialog().getByText(/Everyone has to accept it/)).toBeTruthy();
    await publish();
    expect(save).toHaveBeenCalledWith(null, {
      ...{ title: 'Rules', mustAccept: true },
      content: pageOf(words('Be '), { ...words('kind'), marks: [{ type: 'bold' }] }, words('.')),
      ...{ publish: true, key: expect.any(String) },
    });
    expect(navigation.replace).toHaveBeenCalledWith(`/admin/settings/policies/${ID}`);
  });

  it('is sent with the same key again after an answer that was lost', async () => {
    save.mockRejectedValueOnce(new Error('offline'));
    show(DRAFT);
    cleanup();
    show(null);
    await actor.type(input('Title'), 'Rules');
    await write('Be <b>kind</b>.');
    await press('Save draft');
    await press('Save draft');
    const keys = save.mock.calls.map(([, body]) => (body as { key: string }).key);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });
});

describe('the two ways to say it', () => {
  it('keeps what was written while a link is given', async () => {
    show(null);
    await write('Be kind.');
    await actor.click(screen.getByRole('button', { name: 'A link' }));
    expect(screen.queryByRole('textbox', { name: 'Text' })).toBeNull();
    await actor.click(screen.getByRole('button', { name: 'Text' }));
    expect((await box()).textContent).toBe('Be kind.');
  });
});

describe('a published policy', () => {
  it('asks who has to accept new words', async () => {
    show(POLICY);
    // Plain text from before opens as a page.
    expect((await box()).textContent).toBe('Be kind.');
    await actor.click(await box());
    await write(' Always.');
    await press('Save');
    await actor.click(dialog().getByRole('radio', { name: /Only people who have not/ }));
    await publish();
    expect(sent()).toMatchObject({
      content: { kind: 'page' },
      ...{ revision: 4, acceptAgain: false, publish: true },
    });
    expect(JSON.stringify(sent())).toContain('Always.');
    expect(save.mock.calls[0]?.[0]).toBe(ID);
  });

  it('asks everybody again unless the admin says otherwise', async () => {
    show(POLICY);
    await actor.type(input('Title'), ' 2027');
    await press('Save');
    await publish();
    expect(sent()).toMatchObject({ acceptAgain: true });
  });

  it('asks before everybody is asked to accept it from now on', async () => {
    show({ ...POLICY, mustAccept: false });
    await actor.click(screen.getByRole('switch', { name: 'People must accept this' }));
    await press('Save');
    expect(save).not.toHaveBeenCalled();
    expect(dialog().getByText(/has not accepted it yet has to do so/)).toBeTruthy();
    await actor.click(dialog().getByRole('button', { name: 'Ask people' }));
    expect(sent()).toMatchObject({ mustAccept: true, revision: 4, publish: true });
  });

  it('is saved a second time from what the first save made of it', async () => {
    save.mockResolvedValueOnce({
      kind: 'saved',
      policy: { ...POLICY, mustAccept: false, revision: 5 },
    });
    show(POLICY);
    const toggle = screen.getByRole('switch', { name: 'People must accept this' });
    await actor.click(toggle);
    await press('Save');
    await press('Save');
    const revisions = save.mock.calls.map(([, body]) => (body as { revision: number }).revision);
    expect(revisions).toEqual([4, 5]);
  });

  it('asks nothing when the switch goes off', async () => {
    show(POLICY);
    await actor.click(screen.getByRole('switch', { name: 'People must accept this' }));
    await press('Save');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sent()).toMatchObject({ mustAccept: false, acceptAgain: undefined });
  });

  it('keeps what was typed when someone else changed it', async () => {
    save.mockResolvedValue({ kind: 'refused', reason: 'moved', requestId: null });
    show(POLICY);
    await actor.click(screen.getByRole('switch', { name: 'People must accept this' }));
    await press('Save');
    expect(screen.getByRole('alert').textContent).toMatch(/Someone else changed this policy/);
    expect(screen.getByRole('switch', { name: 'People must accept this' })).toHaveProperty(
      'ariaChecked',
      'false',
    );
  });
});

describe('a save whose answer was lost', () => {
  const MUST = 'People must accept this';
  const lose = async () => {
    save.mockRejectedValueOnce(new Error('offline'));
    const page = show(POLICY);
    await actor.click(screen.getByRole('switch', { name: MUST }));
    await press('Save');
    return page;
  };

  it('offers to reload the page', async () => {
    await lose();
    expect(screen.getByRole('alert').textContent).toMatch(/do not know whether this was saved/);
    navigation.refresh.mockClear();
    await press('Reload');
    expect(navigation.refresh).toHaveBeenCalled();
  });

  it('does not blame someone else when the next one is refused', async () => {
    await lose();
    save.mockResolvedValue({ kind: 'refused', reason: 'moved', requestId: null });
    await press('Save');
    expect(screen.getByRole('alert').textContent).toMatch(/maybe by your last try/);
  });

  it.each([
    ['from there once the page shows that it was saved', false, 5],
    ['from before when the page shows a change of someone else', true, 4],
  ])('goes on %s', async (_what, mustAccept, revision) => {
    const { rerender } = await lose();
    const now = { ...POLICY, mustAccept, revision: 5 };
    rerender(<PolicyScreen policy={now} people={null} />);
    await press('Save');
    expect(save.mock.calls[1]?.[1]).toMatchObject({ revision });
  });
});

describe('a policy that is no longer used', () => {
  const STOP = 'Stop using';
  const stop = vi.mocked(stopPolicyAction);
  const STOPPED = { ...POLICY, stoppedAt: '2027-01-01T10:00:00.000Z', revision: 5 };
  const confirm = async () => {
    await press(STOP);
    expect(stop).not.toHaveBeenCalled();
    const asked = within(screen.getByRole('alertdialog'));
    expect(asked.getByText(/Who accepted it is kept/)).toBeTruthy();
    await actor.click(asked.getByRole('button', { name: STOP }));
  };
  beforeEach(() => stop.mockReset());

  it('is so after one question, and is only read from then on', async () => {
    stop.mockResolvedValue({ kind: 'stopped', policy: STOPPED });
    show(POLICY);
    await confirm();
    expect(stop).toHaveBeenCalledWith(ID, 4);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByText('Be kind.')).toBeTruthy();
    expect(screen.getByText('Version 2, used until Jan 1, 2027')).toBeTruthy();
  });

  it('stays in use when that is refused', async () => {
    stop.mockResolvedValue({ kind: 'refused', reason: 'moved', requestId: null });
    show(POLICY);
    await confirm();
    expect(screen.getByRole('alert').textContent).toMatch(/Someone else changed this policy/);
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
  });

  it('is not offered for a draft', () => {
    show(DRAFT);
    expect(screen.queryByRole('button', { name: STOP })).toBeNull();
  });
});

describe('deleting', () => {
  const DELETE = 'Delete draft';
  const remove = vi.mocked(deleteDraftAction);

  it('takes a draft away after one question, and goes back to the list', async () => {
    remove.mockReset().mockResolvedValue({ kind: 'deleted' });
    show(DRAFT);
    await press(DELETE);
    expect(remove).not.toHaveBeenCalled();
    const asked = within(screen.getByRole('alertdialog'));
    await actor.click(asked.getByRole('button', { name: DELETE }));
    expect(remove).toHaveBeenCalledWith(ID, 4);
    expect(navigation.replace).toHaveBeenCalledWith('/admin/settings/policies');
  });

  it('says why a draft stays', async () => {
    remove.mockReset().mockResolvedValue({ kind: 'refused', reason: 'published', requestId: null });
    show(DRAFT);
    await press(DELETE);
    const asked = within(screen.getByRole('alertdialog'));
    await actor.click(asked.getByRole('button', { name: DELETE }));
    expect(screen.getByRole('alert').textContent).toMatch(/was published meanwhile/);
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it('is not offered for a published policy or one that is not kept yet', () => {
    show(POLICY);
    expect(screen.queryByRole('button', { name: DELETE })).toBeNull();
    cleanup();
    show(null);
    expect(screen.queryByRole('button', { name: DELETE })).toBeNull();
  });
});

describe('who accepted it', () => {
  it('has each person with the day, or not yet', () => {
    show(POLICY, PEOPLE);
    expect(screen.getByText('12 of 40 accepted')).toBeTruthy();
    const rows = within(screen.getByRole('list', { name: 'People' })).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      'Ashap1@example.testDec 31, 2026, version 2',
      'p2@example.testNot yet',
    ]);
    expect(screen.getByRole('button', { name: 'Download CSV' })).toBeTruthy();
  });

  it('is narrowed in the address', async () => {
    show(POLICY, PEOPLE);
    await actor.click(screen.getByRole('button', { name: 'Not yet' }));
    expect(navigation.replace).toHaveBeenCalledWith(`/admin/settings/policies/${ID}?show=no`, {
      scroll: false,
    });
  });

  it.each([
    ['is to read only', { mustAccept: false }],
    ['is no longer used', { stoppedAt: '2027-01-01T10:00:00.000Z' }],
  ])('says nothing of who did not, when the policy %s', (_what, more) => {
    const accepted = { ...PEOPLE, rows: PEOPLE.kind === 'rows' ? PEOPLE.rows.slice(0, 1) : [] };
    show({ ...POLICY, ...more }, accepted as PeopleView);
    expect(screen.getByText('12 people accepted it. Nobody is asked now.')).toBeTruthy();
    expect(screen.queryByText(/of 40 accepted/)).toBeNull();
    expect(screen.queryByText('Not yet')).toBeNull();
    expect(screen.getByRole('button', { name: 'Download CSV' })).toBeTruthy();
  });

  it('still gives the file when all who accepted one no longer used have left', () => {
    const stopped = { ...POLICY, stoppedAt: '2027-01-01T10:00:00.000Z', accepted: 0 };
    show(stopped, { ...PEOPLE, rows: [] } as PeopleView);
    expect(screen.getByText(/The CSV also lists those who have left/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Download CSV' })).toBeTruthy();
  });

  it('is not there for a draft', () => {
    show(DRAFT);
    expect(screen.queryByText('Download CSV')).toBeNull();
  });
});

describe('the list of policies', () => {
  const ENTRY: ShellEntry = {
    key: 'policies',
    label: 'Policies',
    path: '/admin/settings/policies',
    icon: 'shieldCheck',
    summary: '',
  };

  it('says how each stands', () => {
    const optional = { ...POLICY, id: ID.replace('1', '3'), mustAccept: false };
    renderInTheme(
      <PoliciesScreen
        entry={ENTRY}
        view={{ items: [POLICY, optional, { ...DRAFT, id: ID.replace('1', '4') }] }}
      />,
    );
    expect(screen.getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      'Code of conductVersion 2, published Dec 30, 202612 of 40 acceptedMust be accepted',
      'Code of conductVersion 2, published Dec 30, 2026To read only',
      'Code of conductOnly admins see itDraft',
    ]);
  });

  it('does not count those no longer used to the most there can be', () => {
    const stoppedAt = '2027-01-01T10:00:00.000Z';
    const all = Array.from({ length: 20 }, (_one, at) => ({
      ...{ ...POLICY, id: `33333333-3333-4333-8333-0000000000${String(at).padStart(2, '0')}` },
    }));
    const { unmount } = renderInTheme(<PoliciesScreen entry={ENTRY} view={{ items: all }} />);
    expect(screen.queryByRole('button', { name: 'Add a policy' })).toBeNull();
    unmount();
    const items = all.map((policy, at) => (at === 19 ? { ...policy, stoppedAt } : policy));
    renderInTheme(<PoliciesScreen entry={ENTRY} view={{ items }} />);
    expect(screen.getByRole('button', { name: 'Add a policy' })).toBeTruthy();
    expect(screen.getAllByRole('listitem').at(-1)?.textContent).toMatch(/No longer used$/);
  });

  it('says that nobody is asked while there is none', () => {
    renderInTheme(<PoliciesScreen entry={ENTRY} view={{ items: [] }} />);
    expect(screen.getByText('No policies yet')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add a policy' })).toBeTruthy();
  });
});
