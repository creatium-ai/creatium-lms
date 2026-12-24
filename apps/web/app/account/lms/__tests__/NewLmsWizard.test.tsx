import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import type { Created } from '../actions';
import { NewLmsWizard } from '../NewLmsWizard';

const PINE = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const create = vi.hoisted(() => vi.fn<(body: unknown) => Promise<Created>>());
const suggest = vi.hoisted(() => vi.fn<(slug: string) => Promise<string | null>>());
vi.mock('../actions', () => ({ createLmsAction: create }));
vi.mock('../../../start/actions', () => ({ suggestAddress: suggest }));
const location = { assign: vi.fn(), replace: vi.fn(), search: '' };

beforeEach(() => {
  vi.resetAllMocks();
  suggest.mockResolvedValue(null);
  vi.stubGlobal('location', location);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const show = () =>
  renderInTheme(
    <NewLmsWizard
      product={{ name: 'Your LMS', picture: null }}
      host="learn.example.org"
      person="Ria Shah"
      firstName="Ria"
      standard={null}
    />,
  );
const field = (name: RegExp) => screen.getByRole<HTMLInputElement>('textbox', { name });
const send = () => userEvent.click(screen.getByRole('button', { name: 'Continue' }));

it('is the first of the setup steps, with nothing to skip and no code or password', () => {
  show();
  const steps = screen.getByRole('list', { name: 'Setup steps' });
  expect([...steps.querySelectorAll('b')].map((step) => step.textContent)).toEqual([
    'Company',
    'Brand',
    'Content',
    'People',
  ]);
  expect(steps.querySelector('[aria-current]')?.textContent).toContain('Company');
  expect(screen.getAllByRole('textbox')).toHaveLength(2);
  expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
});

it('makes the LMS once, then opens its setup in place of this page', async () => {
  create.mockResolvedValue({ ok: true, id: PINE });
  show();
  await userEvent.type(field(/Company name/), 'Pine School');
  expect(field(/Address/).value).toBe('pine-school');
  expect(screen.getByText('learn.example.org/pine-school')).toBeTruthy();
  await send();
  await waitFor(() => expect(location.replace).toHaveBeenCalled());
  await send().catch(() => undefined);
  expect(create).toHaveBeenCalledExactlyOnceWith({ name: 'Pine School', slug: 'pine-school' });
  // A whole new page, out of the reach of the browser's own Back.
  expect(location.replace).toHaveBeenCalledExactlyOnceWith(
    `/account/lms/open?id=${PINE}&setup=new`,
  );
});

it('says beside the address that it is taken, and keeps what was typed', async () => {
  create.mockResolvedValue({ ok: false, why: 'taken' });
  show();
  await userEvent.type(field(/Company name/), 'Pine School');
  await send();
  await waitFor(() => expect(field(/Address/).getAttribute('aria-invalid')).toBe('true'));
  expect(screen.getByText('This address is taken. Choose another one.')).toBeTruthy();
  expect(screen.queryByText('learn.example.org/pine-school')).toBeNull();
  expect(field(/Company name/).value).toBe('Pine School');
  expect(location.replace).not.toHaveBeenCalled();
});

it('says one line about a taken address, with a free one to try', async () => {
  suggest.mockResolvedValue('pine-2');
  create.mockResolvedValue({ ok: false, why: 'taken' });
  show();
  await userEvent.type(field(/Address/), 'pine');
  expect(await screen.findByText('This address is taken. Try pine-2.')).toBeTruthy();
  await send();
  await waitFor(() => expect(field(/Address/).getAttribute('aria-invalid')).toBe('true'));
  expect(screen.getAllByText(/address is taken/)).toHaveLength(1);
});

it('says on the step why no more can be made', async () => {
  create.mockResolvedValue({ ok: false, why: 'account_limit' });
  show();
  await userEvent.type(field(/Company name/), 'Pine School');
  await send();
  expect(await screen.findByText(/as many LMSs as this site allows/)).toBeTruthy();
  expect(field(/Address/).getAttribute('aria-invalid')).not.toBe('true');
});

it('goes back to My LMSs without making anything', async () => {
  show();
  await userEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(location.assign).toHaveBeenCalledExactlyOnceWith('/account/lms');
  expect(create).not.toHaveBeenCalled();
});
