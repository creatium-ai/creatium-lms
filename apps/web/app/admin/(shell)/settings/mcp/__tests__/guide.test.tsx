import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { Guide } from '../Guide';

afterEach(cleanup);

function open() {
  renderInTheme(<Guide />);
  fireEvent.click(screen.getByRole('button', { name: 'Guide' }));
  return screen.getByRole('dialog', { name: 'How connecting works' });
}

it('stays closed until an admin asks for it, and closes again', async () => {
  renderInTheme(<Guide />);
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Guide' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

it('says what the admin does and what each person goes through', () => {
  const dialog = within(open());
  const admin = dialog.getByRole('region', { name: 'What you do' });
  const learner = dialog.getByRole('region', { name: 'What each person does' });
  expect(within(admin).getAllByRole('listitem')).toHaveLength(4);
  expect(within(learner).getAllByRole('listitem')).toHaveLength(4);
});

it('sends people straight to signing in when the admin added the LMS for everyone', () => {
  const dialog = within(open());
  const [admin, learner] = ['What you do', 'What each person does'].map((name) =>
    within(dialog.getByRole('region', { name })).getAllByRole('listitem'),
  );
  expect(admin?.[2]?.textContent).toContain('People start at step 3');
  expect(learner?.[2]?.textContent).toContain('Sign in');
});

it('says where people find the link, and that it can also come from the admin', () => {
  const person = within(open()).getByRole('region', { name: 'What each person does' });
  const first = within(person).getAllByRole('listitem')[0]?.textContent;
  expect(first).toContain('From their profile menu, or from you.');
});

it.each([
  ['Claude', 'lms-claude'],
  ['ChatGPT', 'lms-chatgpt'],
])('gives the client ID for %s, for when the link is not enough', (name, clientId) => {
  const row = within(open()).getByText(clientId).closest('div');
  expect(row?.textContent).toContain(name);
  expect(row?.closest('li')?.textContent).toContain('If asked, enter this client ID');
});

const WHO = 'Who connects where';
const HOW = 'How connecting works';
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('who connects where', () => {
  it('stands in the same dialog, and leads back', () => {
    open();
    const button = screen.getByRole('button', { name: WHO });
    button.focus();
    press(WHO);
    expect(screen.getByRole('dialog', { name: WHO })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'What you do' })).toBeNull();
    // The way back is where the way in was, so the keyboard stays where it is.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'How it works' }));
    press('How it works');
    expect(screen.getByRole('dialog', { name: HOW })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'What you do' })).toBeTruthy();
  });

  it('says for each role where the link is and what they can ask about', () => {
    open();
    press(WHO);
    const table = within(screen.getByRole('table', { name: WHO }));
    const heads = table.getAllByRole('columnheader').map((head) => head.textContent);
    expect(heads).toEqual(['Who', 'Where', 'Can ask about']);
    const rows = table.getAllByRole('row').slice(1);
    const cells = rows.map((row) =>
      [...row.querySelectorAll('[role="rowheader"], [role="cell"]')].map((c) => c.textContent),
    );
    expect(cells).toEqual([
      ['Admins', 'Profile menu, or Settings\u00a0›\u00a0MCP', 'Courses, people, teams and reports'],
      [
        'Managers and creators',
        'Profile menu in the admin area',
        'Their own teams, or the courses they make',
      ],
    ]);
  });

  it('starts with how it works each time the guide is opened', async () => {
    open();
    press(WHO);
    press('Close');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    press('Guide');
    expect(screen.getByRole('dialog', { name: HOW })).toBeTruthy();
  });
});
