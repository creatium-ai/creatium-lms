import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import { leaveFor, leaveForGood } from '../../../_lms/leave';
import type { Created } from '../actions';
import { NewLmsWizard, type NewLmsWizardProps } from '../NewLmsWizard';

const PINE = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const create = vi.hoisted(() => vi.fn<(body: unknown, tried?: unknown) => Promise<Created>>());
const suggest = vi.hoisted(() => vi.fn<(slug: string) => Promise<string | null>>());
vi.mock('../actions', () => ({ createLmsAction: create }));
vi.mock('../../../start/actions', () => ({ suggestAddress: suggest }));
vi.mock('../../../_lms/leave', () => ({ leaveFor: vi.fn(), leaveForGood: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  suggest.mockResolvedValue(null);
});
afterEach(cleanup);

const show = (refused?: NewLmsWizardProps['refused']) =>
  renderInTheme(
    <NewLmsWizard
      product={{ name: 'Your LMS', picture: null }}
      host="learn.example.org"
      person="Ria Shah"
      firstName="Ria"
      standard={null}
      refused={refused}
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
  await userEvent.dblClick(screen.getByRole('button', { name: 'Continue' }));
  await waitFor(() => expect(leaveForGood).toHaveBeenCalled());
  // Busy until the other page is there: nothing is left to press.
  expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
  expect(create).toHaveBeenCalledExactlyOnceWith({ name: 'Pine School', slug: 'pine-school' }, []);
  // A whole new page, out of the reach of the browser's own Back.
  expect(leaveForGood).toHaveBeenCalledExactlyOnceWith(`/account/lms/open?id=${PINE}&setup=new`);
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
  expect(leaveForGood).not.toHaveBeenCalled();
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

it('says that the address is of an LMS they already have, not only that it is taken', async () => {
  suggest.mockResolvedValue('pine-2');
  create.mockResolvedValue({ ok: false, why: 'yours' });
  show();
  await userEvent.type(field(/Address/), 'pine');
  await send();
  expect(await screen.findByText(/already have an LMS at this address/)).toBeTruthy();
  expect(field(/Address/)).toBe(document.activeElement);
  expect(screen.queryByText(/address is taken/)).toBeNull();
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
  expect(leaveFor).toHaveBeenCalledExactlyOnceWith('/account/lms');
  expect(create).not.toHaveBeenCalled();
});

it('keeps the address after an unclear answer, and says which one to look for first', async () => {
  create.mockResolvedValueOnce({ ok: false, why: 'unknown' });
  show();
  await userEvent.type(field(/Company name/), 'Pine School');
  // From here on the address is in use: by the LMS that was made without an answer.
  suggest.mockResolvedValue('pine-school-2');
  await send();
  expect(await screen.findByText(/No clear answer came back/)).toBeTruthy();
  await waitFor(() => expect(suggest).toHaveBeenCalledWith('pine-school'));
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(field(/Address/).value).toBe('pine-school');
  expect(screen.queryByText(/address is taken/)).toBeNull();
  create.mockResolvedValueOnce({ ok: true, id: PINE });
  await send();
  const wanted = { name: 'Pine School', slug: 'pine-school' };
  expect(create.mock.calls).toEqual([
    [wanted, []],
    [wanted, ['pine-school']],
  ]);
  expect(leaveForGood).toHaveBeenCalledExactlyOnceWith(`/account/lms/open?id=${PINE}&setup=new`);
});

it('remembers every address that got no clear answer, also when the address is changed', async () => {
  create.mockResolvedValue({ ok: false, why: 'unknown' });
  show();
  await userEvent.type(field(/Company name/), 'Pine School');
  const tryAt = async (address: string) => {
    await userEvent.clear(field(/Address/));
    await userEvent.type(field(/Address/), address);
    await send();
    expect(await screen.findByText(/No clear answer came back/)).toBeTruthy();
  };
  await tryAt('pine-one');
  await tryAt('pine-two');
  await tryAt('pine-three');
  expect(create.mock.calls.map(([, tried]) => tried)).toEqual([
    [],
    ['pine-one'],
    ['pine-one', 'pine-two'],
  ]);
});

it('goes on from what sign-up could not make, with the reason', async () => {
  create.mockResolvedValue({ ok: false, why: 'failed' });
  show({ name: 'Birch Bay', slug: 'birch-bay', why: 'taken' });
  expect(screen.getByText('This address is taken. Choose another one.')).toBeTruthy();
  expect(field(/Company name/).value).toBe('Birch Bay');
  await userEvent.type(field(/Address/), '-2');
  expect(screen.queryByText(/address is taken/)).toBeNull();
  await send();
  expect(create).toHaveBeenLastCalledWith({ name: 'Birch Bay', slug: 'birch-bay-2' }, []);
});

it.each(['admin', 'api', 'sign-in'])('says %s cannot be used, with a free one', async (slug) => {
  suggest.mockResolvedValue(`${slug}-2`);
  create.mockResolvedValue({ ok: false, why: 'reserved' });
  show();
  await userEvent.type(field(/Address/), slug);
  const words = `This address can’t be used. Try ${slug}-2.`;
  expect(await screen.findByText(words)).toBeTruthy();
  await send();
  await waitFor(() => expect(field(/Address/).getAttribute('aria-invalid')).toBe('true'));
  expect(screen.getAllByText(words)).toHaveLength(1);
  expect(screen.queryByText(/is taken|3 to 40/)).toBeNull();
});

it.each([
  ['name', /Company name/],
  ['slug', /Address/],
  ['reserved', /Address/],
  ['taken', /Address/],
] as const)('goes to the field to change after %s, each time', async (why, wrong) => {
  create.mockResolvedValue({ ok: false, why });
  show();
  await userEvent.type(field(/Company name/), 'Pine School');
  for (const times of [1, 2]) {
    await send();
    await waitFor(() => expect(field(wrong)).toBe(document.activeElement));
    expect(create).toHaveBeenCalledTimes(times);
  }
});

it('does not look for an LMS at an address that is not allowed', async () => {
  create.mockResolvedValue({ ok: false, why: 'unknown' });
  show();
  await userEvent.type(field(/Company name/), 'Pine School');
  for (const address of ['ab', 'pine-two', 'pine-three']) {
    await userEvent.clear(field(/Address/));
    await userEvent.type(field(/Address/), address);
    await send();
    expect(await screen.findByText(/No clear answer came back/)).toBeTruthy();
  }
  expect(create.mock.calls.map(([, tried]) => tried)).toEqual([[], [], ['pine-two']]);
});
