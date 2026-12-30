import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { reloadPage } from '../../../_lms/leave';
import { changeLookAction } from '../../(shell)/brand/_screen/actions';
import { addSampleAction, finishSetup, saveSetup } from '../actions';
import {
  button,
  COMPANY,
  DONE,
  followHistory,
  FRESH,
  heading,
  openWizard,
  press,
  radio,
} from './kit';

vi.mock('../../_ui/double-tap', () => ({ DOUBLE_TAP_MS: 0 }));
vi.mock('next/navigation', async () => (await import('./navigation')).navigationMock);
vi.mock('../actions', () => ({
  saveSetup: vi.fn(),
  finishSetup: vi.fn(),
  addSampleAction: vi.fn(),
  inviteTeamAction: vi.fn(),
}));
vi.mock('../../(shell)/brand/_screen/actions', () => ({
  changeLookAction: vi.fn(),
  changePictureAction: vi.fn(),
}));
vi.mock('../../../_lms/leave', () => ({ reloadPage: vi.fn() }));

const FIRST = 'Name your company';
const BRAND = 'Make it yours';
const CONTENT = 'Start with a course';
const NOT_SAVED = /name could not be saved/;
const shows = (title: string) => waitFor(() => expect(heading().textContent).toBe(title));
const field = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });
const steps = () =>
  [...screen.getByRole('list', { name: 'Setup steps' }).querySelectorAll('b')].map(
    (step) => step.textContent,
  );

beforeEach(() => {
  vi.resetAllMocks();
  followHistory();
  vi.mocked(finishSetup).mockResolvedValue({ kind: 'saved', setup: DONE });
  vi.mocked(addSampleAction).mockResolvedValue({ kind: 'failed' });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('counts the company as done, on every later step and after a reload', async () => {
  openWizard(`brand&new=${COMPANY}`);
  expect(heading().textContent).toBe(BRAND);
  expect(steps()).toEqual(['Company', 'Brand', 'Content', 'People']);
  press('Skip');
  await shows(CONTENT);
  fireEvent.click(radio('Create a course'));
  expect(new URLSearchParams(location.search).get('new')).toBe(COMPANY);
  press('Continue');
  await shows('Invite your team');
  expect(steps()).toHaveLength(4);
});

it('goes back to the name of the LMS that was made, and never makes another', async () => {
  const saved = { ...FRESH, name: 'Oak Hill', version: 1 };
  vi.mocked(saveSetup).mockResolvedValue({ kind: 'saved', setup: saved });
  openWizard(`brand&new=${COMPANY}`);
  press('Back');
  await shows(FIRST);
  expect(field('Company name').value).toBe('North School');
  expect(field('Address').value).toBe('north-school');
  expect(field('Address').readOnly).toBe(true);
  press('Continue');
  await shows(BRAND);
  expect(saveSetup).not.toHaveBeenCalled();
  press('Back');
  fireEvent.change(field('Company name'), { target: { value: 'Oak Hill' } });
  press('Continue');
  await shows(BRAND);
  expect(saveSetup).toHaveBeenCalledExactlyOnceWith(COMPANY, {
    name: 'Oak Hill',
    previousName: 'North School',
    version: 0,
    finish: false,
  });
});

it('forgets a name that was only tried when the step is skipped', async () => {
  openWizard(`company&new=${COMPANY}`);
  fireEvent.change(field('Company name'), { target: { value: 'Oak Hill' } });
  press('Skip');
  await shows(BRAND);
  press('Back');
  expect(field('Company name').value).toBe('North School');
  expect(saveSetup).not.toHaveBeenCalled();
});

it('says no more that a save failed once the step is skipped', async () => {
  vi.mocked(saveSetup).mockResolvedValue({ kind: 'failed' });
  openWizard(`company&new=${COMPANY}`);
  fireEvent.change(field('Company name'), { target: { value: 'Oak Hill' } });
  press('Continue');
  expect(await screen.findByText(NOT_SAVED)).toBeTruthy();
  press('Skip');
  await shows(BRAND);
  press('Back');
  await shows(FIRST);
  expect(screen.queryByText(NOT_SAVED)).toBeNull();
});

it('names the new LMS in what it saves, so nothing can land in the one before', async () => {
  vi.mocked(addSampleAction).mockResolvedValue({
    kind: 'added',
    course: COMPANY,
    title: 'A short welcome',
  });
  openWizard(`content&new=${COMPANY}`);
  press('Continue');
  await shows('Invite your team');
  press('Skip');
  await shows('Your LMS is ready');
  expect(addSampleAction).toHaveBeenCalledExactlyOnceWith(COMPANY);
  expect(finishSetup).toHaveBeenCalledExactlyOnceWith(COMPANY);
});

it.each(['', 'company', 'company&new=1'])('has no company step for who signed up: "%s"', (step) => {
  openWizard(step);
  expect(heading().textContent).toBe(BRAND);
  expect(steps()).toEqual(['Brand', 'Content', 'People']);
  expect(button('Back')).toBeTruthy();
});

it('shows the color that was chosen when it goes back to the company', async () => {
  openWizard(`brand&new=${COMPANY}`);
  fireEvent.click(radio('Black'));
  const colorOf = () =>
    document.querySelector<HTMLElement>('[style*="--brand"]')?.style.getPropertyValue('--brand');
  const chosen = colorOf();
  press('Back');
  await shows(FIRST);
  expect(chosen).toBeTruthy();
  expect(colorOf()).toBe(chosen);
});

it('says that another LMS was opened, and offers to read the page again', async () => {
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'company_changed' });
  openWizard(`brand&new=${COMPANY}`);
  fireEvent.click(radio('Gold'));
  press('Continue');
  expect(await screen.findByText('You opened another LMS. Nothing was changed.')).toBeTruthy();
  expect(screen.queryByText(/signed out/)).toBeNull();
  expect(heading().textContent).toBe(BRAND);
  press('Reload this page');
  expect(reloadPage).toHaveBeenCalledOnce();
});

it.each([
  ['company_changed', /^You opened another LMS\. Reload this page/],
  ['refused', /access could not be checked/],
] as const)('says why a new name was not saved after %s', async (kind, words) => {
  vi.mocked(saveSetup).mockResolvedValue({ kind });
  openWizard(`company&new=${COMPANY}`);
  fireEvent.change(field('Company name'), { target: { value: 'Oak Hill' } });
  press('Continue');
  expect(await screen.findByText(words)).toBeTruthy();
  expect(screen.queryByText(NOT_SAVED)).toBeNull();
  expect(heading().textContent).toBe(FIRST);
});
