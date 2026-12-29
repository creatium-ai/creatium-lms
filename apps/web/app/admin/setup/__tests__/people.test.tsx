import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { finishSetup, inviteTeamAction } from '../actions';
import type { Given } from '../give-course';
import { button, COMPANY, DONE, followHistory, heading, openWizard, press } from './kit';

vi.mock('../../_ui/double-tap', () => ({ DOUBLE_TAP_MS: 0 }));
vi.mock('next/navigation', async () => (await import('./navigation')).navigationMock);
vi.mock('../actions', () => ({
  saveSetup: vi.fn(),
  finishSetup: vi.fn(),
  addSampleAction: vi.fn(),
  inviteTeamAction: vi.fn(),
}));
vi.mock('../../(shell)/brand/_screen/actions', () => ({}));

const field = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Emails' });
const list = () => screen.getByRole('list', { name: 'Emails' });
const inList = () => [...list().children].map((one) => one.textContent);

beforeEach(() => {
  vi.resetAllMocks();
  followHistory();
  vi.mocked(finishSetup).mockResolvedValue({ kind: 'saved', setup: DONE });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('makes a chip of each address typed or pasted, once', async () => {
  openWizard('people');
  const user = userEvent.setup();
  await user.type(field(), 'jo@example.org{Enter}kim@example.org,');
  expect(inList()).toEqual(['jo@example.org', 'kim@example.org']);
  await user.click(field());
  await user.paste('jo@example.org; lee@example.org\nnot-one');
  expect(inList()).toEqual(['jo@example.org', 'kim@example.org', 'lee@example.org', 'not-one']);
  expect(screen.getByRole('status').textContent).toContain('not-one is not an email address');
  await user.click(button('Remove kim@example.org'));
  expect(document.activeElement).toBe(field());
  await user.keyboard('{Backspace}');
  expect(inList()).toEqual(['jo@example.org', 'lee@example.org']);
});

it('says how to add several, until the first one is there', async () => {
  openWizard('people');
  expect(field().placeholder).toBe('noah@company.com, priya@company.com');
  const hint = screen.getByText('Separate emails with commas.');
  expect(field().getAttribute('aria-describedby')).toBe(hint.id);
  await userEvent.type(field(), 'jo@example.org,');
  expect(field().placeholder).toBe('');
});

it.each([',', ' ', ';', '{Enter}'])('ends an address at %j', async (end) => {
  openWizard('people');
  await userEvent.type(field(), `jo@example.org${end}kim`);
  expect(inList()).toEqual(['jo@example.org']);
  expect(field().value).toBe('kim');
});

it.each([',', ' ', ';'])('ends an address at %j from a keyboard that names no key', (end) => {
  openWizard('people');
  fireEvent.change(field(), { target: { value: `jo@example.org${end}` } });
  expect(inList()).toEqual(['jo@example.org']);
  expect(field().value).toBe('');
});

it('takes a pasted column of a spreadsheet, and the last address when the box is left', async () => {
  openWizard('people');
  const user = userEvent.setup();
  await user.click(field());
  await user.paste('jo@example.org\r\nkim@example.org\r\nlee@example.org\r\n');
  expect(inList()).toEqual(['jo@example.org', 'kim@example.org', 'lee@example.org']);
  await user.type(field(), 'ana@example.org');
  await user.tab();
  expect(inList()).toHaveLength(4);
});

it('puts what is pasted in place of the selected text, and nothing else', async () => {
  openWizard('people');
  const user = userEvent.setup();
  await user.type(field(), 'jo');
  field().setSelectionRange(0, 2);
  await user.paste('kim@example.org');
  expect(inList()).toEqual(['kim@example.org']);
  await user.type(field(), 'lee@.org');
  field().setSelectionRange(4, 4);
  await user.paste('example');
  expect(inList()).toEqual(['kim@example.org', 'lee@example.org']);
});

it('names a wrong address under the box, once, until it is gone', async () => {
  openWizard('people');
  const said = 'nobody is not an email address. Remove it or type it again.';
  await userEvent.type(field(), 'nobody,');
  const line = document.getElementById(field().getAttribute('aria-describedby') ?? '');
  expect(line?.textContent).toBe(said);
  press('Send invites');
  await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(said));
  expect(line?.textContent).toBe('Separate emails with commas.');
  await userEvent.click(button('Remove nobody'));
  expect(screen.queryByRole('alert')).toBeNull();
});

it('sends what is typed too, then finishes setup', async () => {
  vi.mocked(inviteTeamAction).mockResolvedValue({
    kind: 'sent',
    makesAccounts: true,
    results: [{ email: 'jo@example.org', outcome: 'invited', mail: 'sent' }],
  });
  openWizard('people');
  fireEvent.change(field(), { target: { value: 'jo@example.org' } });
  press('Send invites');
  await waitFor(() => expect(heading().textContent).toBe('Your LMS is ready'));
  expect(inviteTeamAction).toHaveBeenCalledExactlyOnceWith(
    COMPANY,
    { emails: ['jo@example.org'], role: null, unitId: null },
    undefined,
  );
});

const COURSE = '5b1f6a0e-6d0f-4b43-8a51-0c6a1c7a0002';
const GETS = 'They also get the course “A short welcome”.';
const inviteWith = (given: Partial<Given>) => {
  vi.mocked(inviteTeamAction).mockResolvedValue({
    kind: 'sent',
    makesAccounts: true,
    results: [{ email: 'jo@example.org', outcome: 'invited', mail: 'sent' }],
    course: { id: COURSE, published: true, left: [], ...given },
  });
  openWizard(`people&course=${COURSE}`, { courseTitle: 'A short welcome' });
  fireEvent.change(field(), { target: { value: 'jo@example.org' } });
  press('Send invites');
  return waitFor(() => expect(heading().textContent).toBe('Your LMS is ready'));
};

it('says which course the people invited get, and sends it along', async () => {
  openWizard(`people&course=${COURSE}`, { courseTitle: 'A short welcome' });
  expect(screen.getByText(new RegExp(GETS))).toBeTruthy();
  cleanup();
  await inviteWith({});
  expect(inviteTeamAction).toHaveBeenLastCalledWith(COMPANY, expect.anything(), COURSE);
  expect(screen.queryByRole('link', { name: 'Enroll people' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Publish the course' })).toBeNull();
});

it('says before the invites go out that the course cannot be deleted after them', () => {
  openWizard(`people&course=${COURSE}`, { courseTitle: 'A short welcome' });
  expect(screen.getByText(/you can unpublish it but not delete it/)).toBeTruthy();
});

it.each([
  ['with the course', { course: { id: COURSE, published: true, left: [] } }, true],
  ['before the course was picked', {}, false],
  [
    'and somebody could not get the course',
    { course: { id: COURSE, published: true, left: ['jo@example.org'] } },
    false,
  ],
])('tells what was given once the invites went out %s', async (_how, more, isSaid) => {
  vi.mocked(inviteTeamAction).mockResolvedValue({
    kind: 'sent',
    makesAccounts: true,
    results: [{ email: 'jo@example.org', outcome: 'invited', mail: 'failed' }],
    ...more,
  });
  openWizard(`people&course=${COURSE}`, { courseTitle: 'A short welcome' });
  fireEvent.change(field(), { target: { value: 'jo@example.org' } });
  press('Send invites');
  await waitFor(() => expect(button('Continue')).toBeTruthy());
  expect(screen.queryByText(new RegExp(GETS)) !== null).toBe(isSaid);
  expect(screen.queryByText(/not delete it/)).toBeNull();
});

it.each([
  ['no course was picked', '', {}],
  ['its name is not known', `&course=${COURSE}`, {}],
  ['the admin may not enroll', `&course=${COURSE}`, { courseTitle: 'A', canEnrol: false }],
])('promises no course when %s', (_why, address, props) => {
  openWizard(`people${address}`, props);
  expect(screen.queryByText(/They also get/)).toBeNull();
});

it('names at the end who has no course yet, with the way to enroll them', async () => {
  const left = ['jo', 'kim', 'lee', 'ana', 'max'].map((name) => `${name}@example.org`);
  await inviteWith({ left });
  const said = 'Without a course yet: jo@example.org, kim@example.org, lee@example.org and 2 more';
  expect(screen.getByText(said)).toBeTruthy();
  const way = screen.getByRole('link', { name: 'Enroll people' });
  expect(way.getAttribute('href')).toBe(`/admin/courses/${COURSE}?enrol=1`);
});

it('says at the end that a draft has to be published first', async () => {
  await inviteWith({ published: false });
  expect(screen.getByText(/get the course once it is published/)).toBeTruthy();
  const way = screen.getByRole('link', { name: 'Publish the course' });
  expect(way.getAttribute('href')).toBe(`/admin/courses/${COURSE}/publish`);
});

it.each([
  ['', /email/i],
  ['nobody', /nobody is not an email address/],
])('sends nothing for %j and says why', async (typed, words) => {
  openWizard('people');
  fireEvent.change(field(), { target: { value: typed } });
  press('Send invites');
  await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(words));
  expect(inviteTeamAction).not.toHaveBeenCalled();
  expect(finishSetup).not.toHaveBeenCalled();
});

it('says so when another tab has changed the company, and invites nobody', async () => {
  vi.mocked(inviteTeamAction).mockResolvedValue({ kind: 'other_company' });
  openWizard('people');
  fireEvent.change(field(), { target: { value: 'jo@example.org' } });
  press('Send invites');
  await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/right company/));
  expect(inList()).toEqual(['jo@example.org']);
  expect(finishSetup).not.toHaveBeenCalled();
});

it('keeps the addresses when no answer comes back, and says some may be invited', async () => {
  vi.mocked(inviteTeamAction).mockRejectedValueOnce(new Error('private'));
  openWizard('people');
  fireEvent.change(field(), { target: { value: 'jo@example.org' } });
  press('Send invites');
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('may have been'));
  expect(screen.getByRole('alert').textContent).not.toContain('private');
  expect(inList()).toEqual(['jo@example.org']);
});

// Setup has no list of people, only the addresses that were typed.
it.each([
  ['no answer comes back', () => Promise.reject(new Error('private'))],
  [
    'the server does not reach the API',
    () => Promise.resolve({ kind: 'refused', reason: 'unreachable', requestId: null } as const),
  ],
])('says to look in People when %s', async (_when, answer) => {
  vi.mocked(inviteTeamAction).mockImplementationOnce(answer);
  openWizard('people');
  fireEvent.change(field(), { target: { value: 'jo@example.org' } });
  press('Send invites');
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Look in People'));
  expect(screen.getByRole('alert').textContent).not.toContain('Check the list');
});

it('shows the links to pass on before going further, and invites nobody twice', async () => {
  const link = 'https://learn.example.org/invite/1';
  vi.mocked(inviteTeamAction).mockResolvedValue({
    kind: 'sent',
    makesAccounts: true,
    results: [{ email: 'jo@example.org', outcome: 'invited', mail: 'not_configured', link }],
  });
  openWizard('people');
  fireEvent.change(field(), { target: { value: 'jo@example.org' } });
  press('Send invites');
  await waitFor(() => expect(button('Continue')).toBeTruthy());
  expect(heading().textContent).toBe('Invite your team');
  expect(finishSetup).not.toHaveBeenCalled();
  // The link is shown once, so going back a step must not lose it.
  expect(screen.getByRole('button', { name: /^Copy link/ })).toBeTruthy();
  press('Back');
  expect(heading().textContent).toBe('Start with a course');
  press('Skip');
  expect(heading().textContent).toBe('Invite your team');
  expect(screen.getByRole('button', { name: /^Copy link/ })).toBeTruthy();
  press('Continue');
  await waitFor(() => expect(heading().textContent).toBe('Your LMS is ready'));
  expect(inviteTeamAction).toHaveBeenCalledOnce();
});

it('tells the admin that links are to be copied where no mail goes out', () => {
  openWizard('people', { mailReady: false });
  expect(screen.getByText('You get a link to copy for each person.')).toBeTruthy();
});
