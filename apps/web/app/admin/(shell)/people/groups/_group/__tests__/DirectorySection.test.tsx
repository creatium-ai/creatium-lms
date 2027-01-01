import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aGroup, aMember, GROUP_ID } from '../../../../../../../test/groups';
import { renderInTheme } from '../../../../../../../test/render';
import { GroupScreen } from '../GroupScreen';
import type { GroupView } from '../load';

const api = vi.hoisted(() => ({
  updateGroup: vi.fn(),
  fetchGroup: vi.fn(),
  removeGroupMembers: vi.fn(),
}));
vi.mock('../../../../../../_api/groups', () => api);
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
const router = { refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/' }));

const OLD = '/Region/Sales';
const CONFLICT = { ok: false, kind: 'conflict', paths: ['directoryPath'] };
const EDIT = 'Edit directory link';
const LINK = 'Link directory group';
const SAVE = 'Save link';
const field = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Directory group path' });
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const ok = (directoryPath: string | null) => ({ ok: true, data: aGroup({ directoryPath }) });

function show(
  directoryPath?: string | null,
  canManage = true,
  source = 'manual',
  sources = ['directory'],
) {
  const view: GroupView = {
    kind: 'group',
    group: aGroup({ source, directoryPath }),
    members: {
      kind: 'rows',
      rows: [{ ...aMember({ sources }), name: 'Lee' }],
      state: { q: null, after: null, page: null, size: 50 },
      recovered: false,
      next: null,
    },
  };
  return renderInTheme(<GroupScreen view={view} canManage={canManage} />);
}

beforeEach(() => Object.values(api).forEach((mock) => mock.mockReset()));
afterEach(cleanup);

describe('directory membership on the group page', () => {
  it('shows how someone joined and offers no removal by hand', () => {
    show(OLD);
    expect(screen.getByText('From the directory')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Options for Lee' })).toBeNull();
    expect(screen.getByText(OLD)).toBeTruthy();
  });

  it('explains why a directory member stays after removing their manual membership', async () => {
    const personId = aMember().id;
    api.removeGroupMembers.mockResolvedValue({
      ok: true,
      data: { removed: [], notMembers: [], stillMembers: [{ personId, sources: ['directory'] }] },
    });
    show(OLD, true, 'manual', ['directory', 'manual']);
    await click('Options for Lee');
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Remove from group' }));
    const dialog = within(await screen.findByRole('alertdialog'));
    await userEvent.click(dialog.getByRole('button', { name: 'Remove' }));
    expect(await screen.findByText(/still belongs through the directory/i)).toBeTruthy();
  });

  it.each([
    [undefined, true, 'manual'],
    [OLD, false, 'manual'],
    [null, true, 'scim'],
  ] as const)('hides the control for path %s, manage %s, source %s', (path, manage, source) => {
    show(path, manage, source);
    expect(screen.queryByRole('button', { name: /directory/i })).toBeNull();
    expect(screen.queryByText(OLD)).toBeNull();
  });

  it('checks a path and sends it exactly, with the link the admin saw', async () => {
    const path = '/Region/West ';
    api.updateGroup.mockResolvedValue(ok(path));
    show(null);
    await click(LINK);
    await userEvent.type(field(), 'Sales');
    await click(SAVE);
    expect(field().getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(field());
    expect(api.updateGroup).not.toHaveBeenCalled();
    await userEvent.clear(field());
    await userEvent.type(field(), path);
    await click(SAVE);
    expect(api.updateGroup).toHaveBeenCalledWith(GROUP_ID, {
      directoryPath: path,
      was: { directoryPath: null },
    });
    expect(await screen.findByText('Directory link saved.')).toBeTruthy();
  });

  it.each([
    ['/West', 'Replace link'],
    [null, 'Unlink'],
  ] as const)('confirms losing the old members before saving %s', async (path, label) => {
    api.updateGroup.mockResolvedValue(ok(path));
    show(OLD);
    await click(EDIT);
    expect(field().value).toBe(OLD);
    if (path) {
      await userEvent.clear(field());
      await userEvent.type(field(), path);
    }
    await click(path ? SAVE : 'Unlink');
    const dialog = within(await screen.findByRole('alertdialog'));
    expect(dialog.getByText(/courses/i)).toBeTruthy();
    expect(api.updateGroup).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole('button', { name: label }));
    expect(api.updateGroup).toHaveBeenCalledWith(GROUP_ID, {
      directoryPath: path,
      was: { directoryPath: OLD },
    });
  });

  it('blocks saving and unlinking during a change to group details', async () => {
    let finish: (answer: object) => void = () => undefined;
    api.updateGroup.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    show(OLD);
    await click(EDIT);
    await userEvent.type(field(), ' West');
    await click('Edit group');
    await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), ' South');
    await click('Save');
    for (const name of [SAVE, 'Unlink']) {
      const button = screen.getByRole<HTMLButtonElement>('button', { name });
      expect(button.disabled).toBe(true);
      await userEvent.click(button);
      expect(screen.queryByRole('alertdialog')).toBeNull();
    }
    finish(ok(OLD));
    await screen.findByText('Saved.');
    await click(SAVE);
    expect(await screen.findByRole('alertdialog')).toBeTruthy();
  });

  it('keeps the path for correction when another group uses it', async () => {
    api.updateGroup.mockResolvedValue({
      ok: false,
      kind: 'conflict',
      paths: ['body.directoryPath'],
    });
    show(null);
    await click(LINK);
    await userEvent.type(field(), OLD);
    await click(SAVE);
    expect(await screen.findByText(/another group already uses/i)).toBeTruthy();
    expect(field().value).toBe(OLD);
  });

  it('shows a concurrent change and confirms before overwriting it', async () => {
    api.updateGroup.mockResolvedValueOnce(CONFLICT);
    api.fetchGroup.mockResolvedValue(ok('/Other'));
    show(null);
    await click(LINK);
    await userEvent.type(field(), OLD);
    await click(SAVE);
    expect(await screen.findByText(/\/Other/)).toBeTruthy();
    expect(field().value).toBe(OLD);
    await click(SAVE);
    expect(await screen.findByRole('alertdialog')).toBeTruthy();
    expect(api.updateGroup).toHaveBeenCalledTimes(1);
  });
});
