import { McpToolGroup } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { Guide } from '../Guide';
import type { GuideProps } from '../guide.data';

afterEach(cleanup);

function open(props: GuideProps = {}) {
  renderInTheme(<Guide {...props} />);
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
  expect(first).toContain('Profile menu, or from you.');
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
      [
        'Admins',
        'Profile menu, or Settings\u00a0›\u00a0Claude and ChatGPT',
        'Courses, people, teams and reports',
      ],
      [
        'Managers and creators',
        'Profile menu in the admin area',
        'Their teams or\u00a0everyone, or\u00a0all courses',
      ],
      ['Auditors', 'Profile menu in the admin area', 'Everyone, and all reports'],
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

const groups = (...off: McpToolGroup[]) =>
  McpToolGroup.options.map((id) => ({ id, on: !off.includes(id), tools: [] }));

it.each([
  ['a company starts', groups('people', 'progress'), 'Which courses are still drafts?'],
  ['progress is off', groups('progress'), 'Who is in my team?'],
  ['all are on', groups(), 'Who is late in my team?'],
  ['an older API has no groups', undefined, 'Which of my courses are unfinished?'],
])('suggests a question that gets an answer when %s', (_, given, question) => {
  const step = within(open({ groups: given }))
    .getByText('Ask for something')
    .closest('li');
  expect(step?.textContent).toContain(`“${question}”`);
});

it('suggests no question while every group is off', () => {
  const none = groups(...McpToolGroup.options);
  const step = within(open({ groups: none }))
    .getByText('Ask for something')
    .closest('li');
  expect(step?.textContent).not.toContain('“');
});

describe('groups of tools that are off', () => {
  const OFF = /Off until you turn/;
  const line = () => screen.getByText(OFF).textContent;

  it('are named where access is turned on, and beside what each role can ask about', () => {
    const dialog = within(open({ groups: groups('people', 'progress') }));
    const words = 'Off until you turn them on: People and teams, Progress and reports.';
    const step = dialog.getByText('Turn on access').closest('li');
    expect(step?.textContent).toContain('Assistants, then each one.');
    expect(step?.textContent).toContain(words);
    press(WHO);
    expect(line()).toContain(words);
  });

  it('are named one by one', () => {
    open({ groups: groups('progress') });
    expect(line()).toContain('Off until you turn it on: Progress and reports.');
  });

  it.each([
    ['all are on', groups()],
    ['an older API has none', undefined],
  ])('are not spoken of while %s', (_, given) => {
    open({ groups: given });
    expect(screen.queryByText(OFF)).toBeNull();
    press(WHO);
    expect(screen.queryByText(OFF)).toBeNull();
  });
});
