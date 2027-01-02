import type { Person, Role } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lesserAdmin, personWith } from '../../../../../../test/me';
import { aPerson, held, PERSON_ID } from '../../../../../../test/people';
import { renderInTheme } from '../../../../../../test/render';
import { changePersonAction } from '../../_actions/actions';
import type { ChangeResult } from '../../_actions/change';
import { REASON_COPY } from '../../_copy/reasons';
import type { PersonView } from '../load';
import { PersonScreen } from '../PersonScreen';
import type { Reason, Viewer } from '../rules';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('../../_actions/actions', () => ({ changePersonAction: vi.fn() }));

const viewerWith = (...roles: Role[]): Viewer => {
  const me = personWith(...roles);
  return { id: me.id, permissions: me.permissions };
};
const ADMIN = viewerWith('admin');
const LESSER: Viewer = lesserAdmin();
const MANAGER = viewerWith('manager');
const action = vi.mocked(changePersonAction);
const answer = (result: ChangeResult) => action.mockResolvedValue(result);
const done = (person: Person): ChangeResult => ({ kind: 'done', person });
const refused = (reason: Reason, person: Person | null = aPerson()): ChangeResult => ({
  kind: 'refused',
  reason,
  person,
});

function show(person: Person = aPerson(), viewer: Viewer = ADMIN, added = false) {
  const view: PersonView = { kind: 'person', person };
  return renderInTheme(<PersonScreen view={view} viewer={viewer} added={added} />);
}
const section = (name: string) => within(screen.getByRole('region', { name }));
const button = (name: string) => screen.getByRole('button', { name });
/** The switches are behind "Change roles", unless they are already open. */
const openRoles = () => {
  if (screen.queryByRole('dialog', { hidden: true }) === null) {
    fireEvent.click(screen.getByRole('button', { name: 'Change roles' }));
  }
  return within(screen.getByRole('dialog', { hidden: true }));
};
const roleSwitch = (name: string) =>
  openRoles().getByRole('switch', { name: new RegExp(`^${name}`), hidden: true });
const dialog = () => within(screen.getByRole('alertdialog'));
const alertText = async () => (await screen.findByRole('alert')).textContent;
const click = (element: HTMLElement) => userEvent.click(element);

async function deactivate(): Promise<void> {
  await click(button('Deactivate'));
  await click(dialog().getByRole('button', { name: 'Deactivate' }));
}
async function give(role: string): Promise<void> {
  await click(roleSwitch(role));
  await click(dialog().getByRole('button', { name: 'Give role' }));
}
async function take(role: string): Promise<void> {
  await click(roleSwitch(role));
  await click(dialog().getByRole('button', { name: 'Remove role' }));
}

beforeEach(() => {
  action.mockReset();
  Object.values(router).forEach((mock) => mock.mockReset());
});
afterEach(cleanup);

describe('one person', () => {
  it('is named in the page heading, with a way back to the list', () => {
    show();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Farid Haddad');
    expect(screen.getByRole('link', { name: 'People' }).getAttribute('href')).toBe('/admin/people');
  });

  it.each([
    ['under their name', aPerson({ email: 'grace.mbeki@example.org' })],
    ['as the heading', aPerson({ email: 'grace.mbeki@example.org', displayName: null })],
  ])('has an email that can break after its @, %s', (_name, person) => {
    show(person);
    const email = screen.getAllByText('grace.mbeki@example.org')[0]!;
    expect(email.innerHTML).toBe('grace.mbeki@<wbr>example.org');
  });

  it('has a heading as small as a long email needs, which goes on after a dot at most', () => {
    const headed = (email: string) => {
      show(aPerson({ email, displayName: null }));
      const heading = screen.getByRole('heading', { level: 1 });
      expect(heading.textContent).toBe(email);
      const shown = [heading.dataset.size, heading.innerHTML];
      cleanup();
      return shown;
    };
    expect(headed('grace.mbeki@example.org')).toEqual([undefined, 'grace.mbeki@<wbr>example.org']);
    expect(headed('sam@northwindtraders.example')).toEqual([
      'long',
      'sam@<wbr>northwindtraders.example',
    ]);
    expect(headed('sam@learning.northwindtraders.example')).toEqual([
      'long',
      'sam@<wbr>learning.<wbr>northwindtraders.<wbr>example',
    ]);
  });

  it('is headed by their email when they have no name', () => {
    show(aPerson({ displayName: null }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('farid.haddad@example.org');
  });

  it('shows name, email and status with what the status means', () => {
    show(aPerson({ status: 'invited', hasSignedIn: false }));
    expect(section('Status').getByText('Added. Has not signed in yet.')).toBeTruthy();
  });

  it('retries unreadable courses without losing an edit to the person', async () => {
    const view: PersonView = { kind: 'person', person: aPerson() };
    const props = { view, viewer: ADMIN, added: false };
    const { rerender } = renderInTheme(<PersonScreen {...props} courses={{ kind: 'problem' }} />);
    const courses = () => section('Courses');
    const error = courses().getByText('The courses could not be loaded.');
    expect(error.getAttribute('role')).toBe('status');
    await click(button('Edit details'));
    const name = () => screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement;
    fireEvent.change(name(), { target: { value: 'New name' } });
    courses().getByRole('button', { name: 'Try again' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(router.refresh).toHaveBeenCalledTimes(1);
    const outcome = await courses().findByText('That did not work. You can try again.');
    expect(getComputedStyle(outcome).textAlign).toBe('start');

    rerender(<PersonScreen {...props} courses={{ kind: 'given', courses: [], more: false }} />);
    expect(courses().getByText('No courses yet.')).toBeTruthy();
    expect(courses().queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(name().value).toBe('New name');
  });

  it('says nothing of groups when the page was given none', () => {
    show();
    expect(screen.queryByRole('region', { name: /groups/i })).toBeNull();
  });
});

describe('a person who may only read', () => {
  it('is told so in plain words', () => {
    show(aPerson(), MANAGER);
    expect(screen.getByText('You can see people, but not change them.')).toBeTruthy();
  });

  it('is offered nothing that changes the person', () => {
    show(aPerson({ roles: [held('author')] }), MANAGER);
    expect(screen.queryByRole('button', { name: /Edit|Deactivate|Reactivate/ })).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('still sees the roles the person holds, each with what it allows', () => {
    show(aPerson({ roles: [held('author', 'scim')] }), MANAGER);
    const roles = section('Roles');
    expect(roles.getByText('Creator')).toBeTruthy();
    expect(roles.getByText('Can manage courses.')).toBeTruthy();
    expect(
      roles.getByText('Given by your directory sync. It cannot be removed here.'),
    ).toBeTruthy();
  });

  it('sees a person with no role as a learner, with what that allows', () => {
    show(aPerson(), MANAGER);
    const roles = within(section('Roles').getByRole('list', { name: 'Roles' }));
    expect(roles.getByText('Learner')).toBeTruthy();
    expect(roles.getByText('Takes courses. No access to the admin area.')).toBeTruthy();
    expect(section('Roles').queryByText(/No roles/)).toBeNull();
  });

  it('does not call a person who holds a role a learner', () => {
    show(aPerson({ roles: [held('author')] }), MANAGER);
    expect(section('Roles').queryByText('Learner')).toBeNull();
  });
});

describe('a person who may do more than the viewer', () => {
  it('cannot be changed, and the page says why before any click', () => {
    show(aPerson({ roles: [held('admin')] }), LESSER);
    expect(screen.getByText(REASON_COPY.above_you)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Edit|Deactivate/ })).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
  });
});

describe('editing the details', () => {
  const edit = async () => click(button('Edit details'));
  const field = (name: string) => screen.getByRole('textbox', { name }) as HTMLInputElement;
  const save = async () => click(button('Save'));
  const retype = async (name: string, text: string) => {
    await userEvent.clear(field(name));
    await userEvent.type(field(name), text);
  };

  it('sends only the name when only the name changed', async () => {
    answer(done(aPerson({ displayName: 'Farid H' })));
    show();
    await edit();
    await retype('Name', ' Farid H ');
    await save();
    expect(action).toHaveBeenCalledWith(PERSON_ID, {
      kind: 'edit',
      changes: { displayName: 'Farid H', was: { displayName: aPerson().displayName } },
    });
  });

  it('sends nothing when nothing changed, and closes', async () => {
    show();
    await edit();
    await save();
    expect(action).not.toHaveBeenCalled();
    expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
  });

  it('sends the old name again after a save without an answer, which may have stored another', async () => {
    const { rerender } = show();
    await edit();
    const name = field('Name').value;
    await retype('Name', 'Farid Wrong');
    answer({ kind: 'unreachable' });
    await save();
    await waitFor(() => expect(button('Save')).toBeTruthy());
    const stored = aPerson({ displayName: 'Farid Wrong' });
    const view: PersonView = { kind: 'person', person: stored };
    rerender(<PersonScreen view={view} viewer={ADMIN} added={false} />);
    await retype('Name', name);
    answer(done(aPerson()));
    await save();
    expect(action).toHaveBeenLastCalledWith(PERSON_ID, {
      kind: 'edit',
      changes: { displayName: name, was: { displayName: name } },
    });
    expect(action).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['spaces around the name', { displayName: ' Farid Haddad\u00a0' }, 'Email', 'new@example.com'],
    ['capitals in the email', { email: 'Farid@Example.com' }, 'Name', 'Farid New'],
  ])('sends only what was changed of a person stored with %s', async (_, stored, label, typed) => {
    const person = aPerson({ hasSignedIn: false, ...stored });
    show(person);
    answer(done(aPerson()));
    await edit();
    await retype(label, typed);
    await save();
    const changes =
      label === 'Name'
        ? { displayName: typed, was: { displayName: person.displayName } }
        : { email: typed, was: { email: person.email } };
    expect(action).toHaveBeenCalledWith(PERSON_ID, { kind: 'edit', changes });
  });

  it('sends nothing after a save that was refused, when all is as it was again', async () => {
    show();
    await edit();
    const name = field('Name').value;
    await retype('Name', 'Farid Wrong');
    answer({ kind: 'failed', requestId: null });
    await save();
    await retype('Name', name);
    await save();
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('lets the email of a person who never signed in be changed', async () => {
    const invited = aPerson({ status: 'invited', hasSignedIn: false });
    answer(done({ ...invited, email: 'new@example.org' }));
    show(invited);
    await edit();
    await retype('Email', 'New@Example.org');
    await save();
    expect(action).toHaveBeenCalledWith(PERSON_ID, {
      kind: 'edit',
      changes: { email: 'new@example.org', was: { email: invited.email } },
    });
  });

  it('fixes the email after the first sign-in, and says why', async () => {
    show();
    await edit();
    expect(field('Email').readOnly).toBe(true);
    expect(
      screen.getByText(
        'Fixed after the first sign-in, because sign-in is matched on this address.',
      ),
    ).toBeTruthy();
  });

  it('refuses an empty name here, with the same rule the API has', async () => {
    show();
    await edit();
    await userEvent.clear(field('Name'));
    await save();
    expect(screen.getByText('Enter a name of up to 200 characters.')).toBeTruthy();
    expect(action).not.toHaveBeenCalled();
  });

  it('refuses an email that is not one', async () => {
    show(aPerson({ status: 'invited', hasSignedIn: false }));
    await edit();
    await retype('Email', 'nope');
    await save();
    expect(field('Email').getAttribute('aria-invalid')).toBe('true');
    expect(action).not.toHaveBeenCalled();
  });

  it('puts a field the API refused on that field', async () => {
    answer({ kind: 'invalid', fields: ['displayName'] });
    show();
    await edit();
    await retype('Name', 'Someone');
    await save();
    await waitFor(() => expect(field('Name').getAttribute('aria-invalid')).toBe('true'));
  });

  it.each<[Reason]>([['email_taken'], ['email_fixed']])(
    'puts "%s" on the email field',
    async (reason) => {
      const invited = aPerson({ status: 'invited', hasSignedIn: false });
      answer(refused(reason, invited));
      show(invited);
      await edit();
      await retype('Email', 'taken@example.org');
      await save();
      expect(await screen.findByText(REASON_COPY[reason])).toBeTruthy();
      expect(field('Email').getAttribute('aria-invalid')).toBe('true');
    },
  );

  it('goes to the name field when the name is refused here', async () => {
    show();
    await edit();
    await userEvent.clear(field('Name'));
    await save();
    expect(document.activeElement).toBe(field('Name'));
  });

  it('goes to the email field when the API says the email is taken', async () => {
    const invited = aPerson({ status: 'invited', hasSignedIn: false });
    answer(refused('email_taken', invited));
    show(invited);
    await edit();
    await retype('Email', 'taken@example.org');
    await save();
    await waitFor(() => expect(document.activeElement).toBe(field('Email')));
  });

  it('shows the email as it now is once it was fixed by a sign-in', async () => {
    const invited = aPerson({ status: 'invited', hasSignedIn: false });
    answer(refused('email_fixed', aPerson()));
    show(invited);
    await edit();
    await retype('Email', 'new@example.org');
    await save();
    await waitFor(() => expect(field('Email').value).toBe('farid.haddad@example.org'));
  });

  it('closes after saving and puts focus back on the button', async () => {
    answer(done(aPerson({ displayName: 'Farid H' })));
    show();
    await edit();
    await retype('Name', 'Farid H');
    await save();
    await waitFor(() => expect(document.activeElement).toBe(button('Edit details')));
    expect(screen.getByText('Saved.').closest('[role="status"]')).not.toBeNull();
  });

  it('keeps what was typed when the save is refused', async () => {
    answer(refused('permission_lost'));
    show();
    await edit();
    await retype('Name', 'Farid H');
    await save();
    expect(await alertText()).toBe(REASON_COPY.permission_lost);
    expect(field('Name').value).toBe('Farid H');
  });

  it("does not send back a colleague's new name that came while the form was open", async () => {
    const invited = aPerson({ status: 'invited', hasSignedIn: false });
    answer(done({ ...invited, displayName: 'New name', email: 'new@example.org' }));
    const { rerender } = show(invited);
    await edit();
    await retype('Email', 'new@example.org');
    const view: PersonView = { kind: 'person', person: { ...invited, displayName: 'New name' } };
    rerender(<PersonScreen view={view} viewer={ADMIN} added={false} />);
    await save();
    expect(action).toHaveBeenCalledWith(PERSON_ID, {
      kind: 'edit',
      changes: { email: 'new@example.org', was: { email: invited.email } },
    });
  });

  it('sends no email once the person signed in while the form was open', async () => {
    const invited = aPerson({ status: 'invited', hasSignedIn: false });
    answer(done(aPerson({ displayName: 'Farid H' })));
    const { rerender } = show(invited);
    await edit();
    await retype('Email', 'new@example.org');
    await retype('Name', 'Farid H');
    rerender(
      <PersonScreen view={{ kind: 'person', person: aPerson() }} viewer={ADMIN} added={false} />,
    );
    await save();
    expect(action).toHaveBeenCalledWith(PERSON_ID, {
      kind: 'edit',
      changes: { displayName: 'Farid H', was: { displayName: invited.displayName } },
    });
  });

  it('can be cancelled without sending anything', async () => {
    show();
    await edit();
    await retype('Name', 'Other');
    await click(button('Cancel'));
    expect(action).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Farid Haddad');
  });
});

describe('the file of their data', () => {
  const download = () => section('Status').queryByRole('button', { name: 'Download their data' });

  it.each(['active', 'invited', 'deactivated'] as const)('is there for one who is %s', (status) => {
    show(aPerson({ status }));
    expect(download()).not.toBeNull();
  });

  it('is not offered to who may only look, nor of a person who may do more', () => {
    show(aPerson(), MANAGER);
    expect(download()).toBeNull();
    cleanup();
    show(aPerson({ roles: [held('admin')] }), LESSER);
    expect(download()).toBeNull();
  });

  it('is asked for by their id, and says when it could not be made', async () => {
    const send = vi.fn(async () => new Response('{}', { status: 429 }));
    vi.stubGlobal('fetch', send);
    show();
    const status = section('Status').getByRole('status', { name: 'Download' });
    await click(button('Download their data'));
    expect(status.textContent).toMatch(/Too many downloads/);
    expect(send.mock.calls).toEqual([[`/admin-api/people/${PERSON_ID}/data-export`]]);
    vi.unstubAllGlobals();
  });
});

describe('deactivating and reactivating', () => {
  it('is a box of its own that says what it does', async () => {
    show();
    const box = section('Turn off this account');
    expect(box.getByText('They can no longer sign in. Their progress is kept.')).toBeTruthy();
    expect(box.getByRole('button', { name: 'Deactivate' })).toBeTruthy();
    expect(section('Status').queryByRole('button', { name: 'Deactivate' })).toBeNull();
  });

  it('says how to turn the account of a deactivated person on again', () => {
    show(aPerson({ status: 'deactivated' }));
    const box = section('Turn this account on again');
    expect(box.getByText('They can sign in again, with the roles they had.')).toBeTruthy();
    expect(box.getByRole('button', { name: 'Reactivate' })).toBeTruthy();
  });

  it('asks first, saying what it means', async () => {
    show();
    await click(button('Deactivate'));
    expect(dialog().getByText('Deactivate Farid Haddad?')).toBeTruthy();
    expect(dialog().getByText(/will not be able to sign in/)).toBeTruthy();
    expect(action).not.toHaveBeenCalled();
  });

  it('does nothing when the question is cancelled', async () => {
    show();
    await click(button('Deactivate'));
    await click(dialog().getByRole('button', { name: 'Cancel' }));
    expect(action).not.toHaveBeenCalled();
  });

  it('deactivates once confirmed, and says so', async () => {
    answer(done(aPerson({ status: 'deactivated' })));
    show();
    await deactivate();
    expect(action).toHaveBeenCalledWith(PERSON_ID, { kind: 'deactivate' });
    expect(await screen.findByText('Farid Haddad is deactivated and cannot sign in.')).toBeTruthy();
  });

  it('offers to reactivate a deactivated person, saying what it means', async () => {
    answer(done(aPerson()));
    show(aPerson({ status: 'deactivated' }));
    await click(button('Reactivate'));
    expect(dialog().getByText(/sign in again, with the roles they had/)).toBeTruthy();
    await click(dialog().getByRole('button', { name: 'Reactivate' }));
    expect(action).toHaveBeenCalledWith(PERSON_ID, { kind: 'reactivate' });
  });

  it('does not offer to deactivate yourself, and says why', () => {
    show(aPerson({ id: ADMIN.id, roles: [held('admin')] }));
    expect((button('Deactivate') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(REASON_COPY.yourself)).toBeTruthy();
  });

  it('ties the reason to the button, for a screen reader', () => {
    show(aPerson({ id: ADMIN.id, roles: [held('admin')] }));
    const described = button('Deactivate').getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(described)?.textContent).toBe(REASON_COPY.yourself);
  });

  it('sends one request for a double click on the confirm button', async () => {
    let finish: (result: ChangeResult) => void = () => undefined;
    action.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    show();
    await click(button('Deactivate'));
    await userEvent.dblClick(dialog().getByRole('button', { name: 'Deactivate' }));
    finish(done(aPerson({ status: 'deactivated' })));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('sends one request for two clicks before the dialog shows it is busy', async () => {
    action.mockReturnValue(new Promise(() => undefined));
    show();
    await click(button('Deactivate'));
    const confirm = dialog().getByRole('button', { name: 'Deactivate' });
    act(() => {
      fireEvent.click(confirm);
      fireEvent.click(confirm);
    });
    expect(action).toHaveBeenCalledTimes(1);
  });
});

describe('roles', () => {
  it('describes every role in one line', () => {
    show();
    expect(openRoles().getByText('Can do everything in the admin area.')).toBeTruthy();
  });

  it('asks before giving a role, naming the person, the role and what it allows', async () => {
    show();
    await click(roleSwitch('Creator'));
    expect(dialog().getByText('Give Farid Haddad the Creator role?')).toBeTruthy();
    expect(dialog().getByText('Can manage courses.')).toBeTruthy();
    expect(action).not.toHaveBeenCalled();
  });

  it('gives the role once confirmed', async () => {
    answer(done(aPerson({ roles: [held('author')] })));
    show();
    await give('Creator');
    expect(action).toHaveBeenCalledWith(PERSON_ID, { kind: 'give_role', role: 'author' });
    expect(await screen.findByText('Farid Haddad now has the Creator role.')).toBeTruthy();
  });

  it('gives nothing when the question is cancelled', async () => {
    show();
    await click(roleSwitch('Creator'));
    await click(dialog().getByRole('button', { name: 'Cancel' }));
    expect(action).not.toHaveBeenCalled();
    expect(roleSwitch('Creator').getAttribute('aria-checked')).toBe('false');
  });

  it('shows the reason under the role when the API refuses after the confirm', async () => {
    answer(refused('role_above_you'));
    show();
    await give('Creator');
    expect(await alertText()).toBe(REASON_COPY.role_above_you);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('sends one request for a double click on "Give role"', async () => {
    let finish: (result: ChangeResult) => void = () => undefined;
    action.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    show();
    await click(roleSwitch('Creator'));
    await userEvent.dblClick(dialog().getByRole('button', { name: 'Give role' }));
    finish(done(aPerson({ roles: [held('author')] })));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('removes a role after a yes', async () => {
    answer(done(aPerson()));
    show(aPerson({ roles: [held('author')] }));
    await take('Creator');
    expect(action).toHaveBeenCalledWith(PERSON_ID, {
      kind: 'remove_role',
      role: 'author',
      mode: 'reviewed',
    });
    expect(await screen.findByText('Farid Haddad no longer has the Creator role.')).toBeTruthy();
  });

  it('says so when a removed role stays because another source gives it', async () => {
    answer(done(aPerson({ roles: [held('author', 'scim')] })));
    show(aPerson({ roles: [held('author', 'manual', 'scim')] }));
    await take('Creator');
    expect(
      await screen.findByText(
        'Removed here, but Farid Haddad still has the Creator role from your directory sync.',
      ),
    ).toBeTruthy();
  });

  it('warns before the click that removing will not take such a role away', () => {
    show(aPerson({ roles: [held('author', 'manual', 'scim')] }));
    openRoles();
    expect(
      screen.getByText(
        'Also given by your directory sync. Removing it here will not take it away.',
      ),
    ).toBeTruthy();
  });

  it('does not offer to remove a role no admin gave', () => {
    show(aPerson({ roles: [held('author', 'scim')] }));
    expect((roleSwitch('Creator') as HTMLButtonElement).disabled).toBe(true);
  });

  it('does not offer a role above the viewer, and says why', () => {
    show(aPerson(), LESSER);
    expect((roleSwitch('Admin') as HTMLButtonElement).disabled).toBe(true);
    expect(openRoles().getByText(REASON_COPY.role_above_you)).toBeTruthy();
  });

  it('never flips a switch before the API has answered', async () => {
    action.mockReturnValue(new Promise(() => undefined));
    show(aPerson({ roles: [held('author')] }));
    await take('Creator');
    expect(roleSwitch('Creator').getAttribute('aria-checked')).toBe('true');
  });

  it('lists a role this build does not know, as text', () => {
    show(aPerson({ roles: [held('librarian')] }));
    const roles = openRoles();
    expect(roles.getByText('librarian')).toBeTruthy();
    expect(roles.getByText('This version of the admin area does not know this role.')).toBeTruthy();
  });
});

describe('a refusal on a role, once the page shows the person afresh', () => {
  const rolesAlert = async () =>
    within(await screen.findByRole('region', { name: 'Roles' })).getByRole('alert');

  it('stays when the viewer may no longer manage roles', async () => {
    const author = aPerson({ roles: [held('author')] });
    answer(refused('permission_lost', author));
    const { rerender } = show(author);
    await take('Creator');
    await screen.findByRole('alert');
    rerender(
      <PersonScreen view={{ kind: 'person', person: author }} viewer={MANAGER} added={false} />,
    );
    expect((await rolesAlert()).textContent).toBe(REASON_COPY.permission_lost);
  });

  it('stays when the person turned out to be above the viewer', async () => {
    const promoted = aPerson({ roles: [held('author'), held('admin')] });
    answer(refused('above_you', promoted));
    const { rerender } = show(aPerson({ roles: [held('author')] }));
    await take('Creator');
    await screen.findAllByRole('alert');
    rerender(
      <PersonScreen view={{ kind: 'person', person: promoted }} viewer={LESSER} added={false} />,
    );
    expect((await rolesAlert()).textContent).toBe(REASON_COPY.above_you);
  });
});

describe('every refusal has its own words, next to the action', () => {
  it.each<[string, Reason]>([
    ['deactivating yourself', 'yourself'],
    ['someone who may do more than you', 'above_you'],
    ['the last active admin', 'last_it_admin'],
    ['a permission taken away meanwhile', 'permission_lost'],
    ['a refusal nothing explains', 'not_allowed'],
    ['a change that no longer fits', 'conflict'],
  ])('%s, on deactivate', async (_name, reason) => {
    answer(refused(reason));
    show();
    await deactivate();
    expect(
      within(screen.getByRole('region', { name: 'Turn off this account' })).getByRole('alert')
        .textContent,
    ).toBe(REASON_COPY[reason]);
  });

  it.each<[string, Reason]>([
    ['your own last role that manages roles', 'own_admin_role'],
    ['a role above your own', 'role_above_you'],
    ['the last active admin', 'last_it_admin'],
  ])('%s, on removing a role', async (_name, reason) => {
    const person = aPerson({
      roles: [held('admin')],
      adminGrantReview: { admin: PERSON_ID, itAdmin: null },
    });
    answer(refused(reason, person));
    show(person);
    await take('Admin');
    expect(openRoles().getByRole('alert').textContent).toBe(REASON_COPY[reason]);
  });
});

describe('answers that are not a yes or a no', () => {
  it('shows "no longer exists" when the person was removed meanwhile', async () => {
    answer({ kind: 'gone' });
    show();
    await deactivate();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'This person no longer exists' }),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to people' }).getAttribute('href')).toBe(
      '/admin/people',
    );
  });

  it('says the change may or may not be saved when no answer came, and offers a reload', async () => {
    answer({ kind: 'unreachable' });
    show();
    await deactivate();
    expect(await alertText()).toContain('may or may not have been saved');
    await click(button('Reload'));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('takes the "may or may not" message away once reloaded', async () => {
    answer({ kind: 'unreachable' });
    show();
    await deactivate();
    await alertText();
    await click(button('Reload'));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('still says "no longer exists" once the page itself learns the person is gone', async () => {
    answer({ kind: 'gone' });
    const { rerender } = show();
    await deactivate();
    rerender(<PersonScreen view={{ kind: 'missing' }} viewer={ADMIN} added={false} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'This person no longer exists',
    );
  });

  it('shows the reference of an unexpected failure', async () => {
    answer({ kind: 'failed', requestId: 'req-5' });
    show();
    await deactivate();
    expect(await alertText()).toContain('Reference: req-5');
  });

  it('says the change may have been saved when no answer comes back', async () => {
    action.mockRejectedValue(new Error('boom'));
    show();
    await deactivate();
    expect(await alertText()).toContain('may or may not have been saved');
  });

  it('never shows the text of a thrown error', async () => {
    action.mockRejectedValue(new Error('secret-detail'));
    show();
    await deactivate();
    await alertText();
    expect(document.body.textContent).not.toContain('secret-detail');
  });

  it('reloads through the sign-in check when signed out meanwhile', async () => {
    answer({ kind: 'signed_out' });
    show();
    await deactivate();
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
  });
});

describe('a view that went stale', () => {
  const STALE =
    'Someone else changed this person while you had the page open. You now see them as they are.';

  it('says so when a refusal comes back with a person that changed meanwhile', async () => {
    answer(refused('above_you', aPerson({ roles: [held('admin')] })));
    show();
    await deactivate();
    expect(await screen.findByText(STALE)).toBeTruthy();
  });

  it('says so when a saved change comes back with more than that change', async () => {
    answer(done(aPerson({ status: 'deactivated', displayName: 'Renamed Meanwhile' })));
    show();
    await deactivate();
    expect(await screen.findByText(STALE)).toBeTruthy();
  });

  it('says nothing when only the viewer changed the person', async () => {
    answer(done(aPerson({ status: 'deactivated', updatedAt: '2026-12-01T00:00:00.000Z' })));
    show();
    await deactivate();
    await screen.findByText(/is deactivated/);
    expect(screen.queryByText(STALE)).toBeNull();
  });

  it('shows the fresh person once the page is given them', async () => {
    answer(refused('above_you', aPerson({ roles: [held('admin')] })));
    const { rerender } = show();
    await deactivate();
    const view: PersonView = { kind: 'person', person: aPerson({ roles: [held('admin')] }) };
    rerender(<PersonScreen view={view} viewer={LESSER} added={false} />);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.queryByRole('button', { name: 'Deactivate' })).toBeNull();
  });
});

describe('a person who cannot be shown', () => {
  it('says nobody is at an address with no person, with a way back', () => {
    renderInTheme(<PersonScreen view={{ kind: 'missing' }} viewer={ADMIN} added={false} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'This person does not exist',
    );
    expect(screen.getByRole('link', { name: 'Back to people' })).toBeTruthy();
  });

  it('says why when the API could not be reached, and offers to try again', () => {
    const view: PersonView = {
      kind: 'problem',
      problem: { kind: 'unavailable', reason: 'network' },
    };
    renderInTheme(<PersonScreen view={view} viewer={ADMIN} added={false} />);
    expect(screen.getByText('We could not reach the server')).toBeTruthy();
    expect(button('Try again')).toBeTruthy();
  });
});

describe('a person who was just added', () => {
  const invited = aPerson({ status: 'invited', hasSignedIn: false });

  it('is told that no invite was sent yet, where to send one and how sign-in finds them', () => {
    show(invited, ADMIN, true);
    expect(screen.getByText(/^Added\. No invite has been sent yet/)).toBeTruthy();
    expect(screen.getByText(/matched to it the first time they sign in/)).toBeTruthy();
  });

  it('takes the mark out of the address, so a reload does not repeat it', () => {
    window.history.replaceState(null, '', `/admin/people/${PERSON_ID}?added=1`);
    show(invited, ADMIN, true);
    expect(window.location.search).toBe('');
  });

  it('says nothing of the kind on an ordinary visit', () => {
    show(invited);
    expect(screen.queryByText(/No invite has been sent yet/)).toBeNull();
  });
});

describe('a role change still on its way when the roles are closed', () => {
  it('says on the page that it may not have been saved', async () => {
    let finish: (result: ChangeResult) => void = () => undefined;
    action.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    show(aPerson({ roles: [held('author')] }));
    await take('Creator');
    await click(button('Done'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await act(async () => finish({ kind: 'unreachable' }));
    expect(await alertText()).toContain('may or may not have been saved');
  });

  it('does not say again on the page what was already said with the switches', async () => {
    answer({ kind: 'unreachable' });
    show(aPerson({ roles: [held('author')] }));
    await take('Creator');
    expect(await alertText()).toContain('may or may not have been saved');
    await click(button('Done'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
