import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { changeLookAction } from '../../(shell)/brand/_screen/actions';
import { invitePeopleAction } from '../../(shell)/people/_actions/invite-actions';
import { addSampleAction, finishSetup, saveSetup } from '../actions';
import { setupOpenedCookie } from '../first-visit';
import {
  COMPANY,
  DONE,
  followHistory,
  FRESH,
  heading,
  openWizard,
  PLAIN,
  press,
  radio,
} from './kit';

const tap = vi.hoisted(() => ({ ms: 0 }));
vi.mock('../../_ui/double-tap', () => ({
  get DOUBLE_TAP_MS() {
    return tap.ms;
  },
}));
vi.mock('next/navigation', async () => (await import('./kit')).navigationMock);
vi.mock('../actions', () => ({
  saveSetup: vi.fn(),
  finishSetup: vi.fn(),
  addSampleAction: vi.fn(),
}));
vi.mock('../../(shell)/people/_actions/invite-actions', () => ({ invitePeopleAction: vi.fn() }));
vi.mock('../../(shell)/brand/_screen/actions', () => ({
  changeLookAction: vi.fn(),
  changePictureAction: vi.fn(),
}));

const CONTENT = 'Start with a course';
const COURSE = '5b1f6a0e-6d0f-4b43-8a51-0c6a1c7a0002';
const PEOPLE = 'Invite your team';
const READY = 'Your LMS is ready';
const INK = { mainColor: '#1D2424', accentColor: '#D9A73E' };
const ways = () =>
  screen.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')]);
const nothingSaved = () => {
  for (const action of [saveSetup, changeLookAction, addSampleAction]) {
    expect(action).not.toHaveBeenCalled();
  }
  expect(invitePeopleAction).not.toHaveBeenCalled();
};

beforeEach(() => {
  tap.ms = 0;
  vi.resetAllMocks();
  followHistory();
  vi.mocked(finishSetup).mockResolvedValue({ kind: 'saved', setup: DONE });
  vi.mocked(addSampleAction).mockResolvedValue(COURSE);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it.each(['', 'sign-in', 'other', 'ready', 'ready&step=content'])(
  'starts with the brand for "%s" and leaves the focus alone',
  (step) => {
    openWizard(step);
    expect(heading().textContent).toBe('Make it yours');
    expect(heading()).not.toBe(document.activeElement);
    // The name was given at sign-up, so nobody is asked twice.
    expect(screen.queryByRole('textbox', { name: 'Company name' })).toBeNull();
  },
);

it('counts opening setup as the first visit, so Home does not bring the person back', () => {
  openWizard();
  expect(document.cookie).toContain(`${setupOpenedCookie(COMPANY)}=1`);
});

it('can be skipped from start to end, saving nothing but that setup is done', async () => {
  openWizard();
  for (const next of [CONTENT, PEOPLE, READY]) {
    press('Skip');
    await waitFor(() => expect(heading().textContent).toBe(next));
    expect(heading()).toBe(document.activeElement);
  }
  nothingSaved();
  expect(finishSetup).toHaveBeenCalledExactlyOnceWith(COMPANY);
  expect(screen.getByText('learn.example.org/north-school')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Open my LMS' }).getAttribute('href')).toBe('/admin');
});

it('forgets a color that was only tried when the step is skipped', () => {
  openWizard();
  fireEvent.click(radio('Ink'));
  press('Skip');
  press('Back');
  expect(radio('Teal').checked).toBe(true);
  nothingSaved();
});

it('saves a chosen color once Continue is pressed', async () => {
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'done', brand: { ...PLAIN, look: INK } });
  openWizard();
  fireEvent.click(radio('Ink'));
  expect(changeLookAction).not.toHaveBeenCalled();
  press('Continue');
  await waitFor(() => expect(heading().textContent).toBe(CONTENT));
  expect(changeLookAction).toHaveBeenCalledExactlyOnceWith(INK);
});

it('stays on the brand and says so when the color could not be saved', async () => {
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'unreachable' });
  openWizard();
  fireEvent.click(radio('Gold'));
  press('Continue');
  await waitFor(() => expect(screen.getByRole('alert').textContent).not.toBe(''));
  expect(heading().textContent).toBe('Make it yours');
  expect(radio('Gold').checked).toBe(true);
  press('Skip');
  expect(heading().textContent).toBe(CONTENT);
});

it('asks for the name only on an install that has none, and leaves setup open', async () => {
  const initial = { ...FRESH, slug: null, name: 'My organisation' };
  const setup = { ...initial, name: 'Oak Hill', version: 1 };
  vi.mocked(saveSetup).mockResolvedValue({ kind: 'saved', setup });
  openWizard('', { initial });
  const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Company name' });
  expect(field.value).toBe('');
  fireEvent.change(field, { target: { value: 'x'.repeat(81) } });
  press('Continue');
  await waitFor(() => expect(field.getAttribute('aria-invalid')).toBe('true'));
  expect(field).toBe(document.activeElement);
  fireEvent.change(field, { target: { value: ' Oak Hill ' } });
  press('Continue');
  await waitFor(() => expect(heading().textContent).toBe(CONTENT));
  expect(saveSetup).toHaveBeenCalledExactlyOnceWith(COMPANY, {
    name: 'Oak Hill',
    version: 0,
    finish: false,
  });
});

it('adds the sample course, and says so when it could not', async () => {
  vi.mocked(addSampleAction).mockResolvedValueOnce(null);
  openWizard('content');
  press('Continue');
  await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/could not be added/));
  press('Continue');
  await waitFor(() => expect(heading().textContent).toBe(PEOPLE));
  press('Skip');
  await waitFor(() => expect(heading().textContent).toBe(READY));
  expect(ways()).toEqual([
    ['Open the sample course', `/admin/courses/${COURSE}`],
    ['Open my LMS', '/admin'],
  ]);
});

it('takes nothing but the id of a course from the address', () => {
  openWizard('ready&course=../../evil', { initial: DONE });
  expect(ways()[0]).toEqual(['Open my LMS', '/admin']);
});

it('keeps "Create a course" through Back and a reload, and offers to make it at the end', async () => {
  openWizard('content');
  expect(screen.getAllByRole('radio')).toHaveLength(2);
  expect(radio('Try a sample course').checked).toBe(true);
  fireEvent.click(radio('Create a course'));
  press('Continue');
  expect(heading().textContent).toBe(PEOPLE);
  press('Back');
  expect(radio('Create a course').checked).toBe(true);
  press('Back');
  press('Continue');
  await waitFor(() => expect(heading().textContent).toBe(CONTENT));
  cleanup();
  openWizard(new URLSearchParams(location.search).toString().replace('step=', ''));
  expect(radio('Create a course').checked).toBe(true);
  press('Continue');
  press('Skip');
  await waitFor(() => expect(heading().textContent).toBe(READY));
  nothingSaved();
  expect(ways()).toEqual([
    ['Create my course', '/admin/courses/new'],
    ['Open my LMS', '/admin'],
  ]);
});

it('goes on with the usual way in when the course step is skipped', async () => {
  openWizard('content&start=create');
  press('Skip');
  press('Skip');
  await waitFor(() => expect(heading().textContent).toBe(READY));
  expect(ways().map(([words]) => words)).toEqual(['Open my LMS', 'Create a course']);
});

it('stays on People when setup could not be saved, and tries again', async () => {
  vi.mocked(finishSetup).mockResolvedValueOnce({ kind: 'failed' });
  openWizard('people');
  press('Skip');
  await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/try again/i));
  press('Skip');
  await waitFor(() => expect(heading().textContent).toBe(READY));
});

it('does not take the second half of a double tap for an answer', () => {
  tap.ms = 60_000;
  openWizard('content');
  press('Back');
  press('Skip');
  expect(heading().textContent).toBe('Make it yours');
});
