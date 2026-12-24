import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AdminTheme } from '../../../admin/_look/AdminTheme';
import type { Created } from '../actions';
import { NewLmsForm, type NewLmsFormProps } from '../NewLmsForm';

const create = vi.hoisted(() => vi.fn<(body: unknown) => Promise<Created>>());
vi.mock('../actions', () => ({ createLmsAction: create }));
vi.mock('../../../start/actions', () => ({ suggestAddress: () => Promise.resolve(null) }));

beforeEach(() => create.mockReset());

const show = (refused?: NewLmsFormProps['refused']) =>
  render(
    <AdminTheme look={null}>
      <NewLmsForm host="learn.example.org" refused={refused} />
    </AdminTheme>,
  );
const field = (name: RegExp) => screen.getByRole<HTMLInputElement>('textbox', { name });
const fill = async () => {
  await userEvent.type(field(/Company name/), 'Pine School');
};
const send = () => userEvent.click(screen.getByRole('button', { name: 'Create LMS' }));

afterEach(cleanup);

it('suggests the address from the name', async () => {
  create.mockResolvedValue({ ok: false, why: 'failed' });
  show();
  await fill();
  expect(field(/Address/).value).toBe('pine-school');
  expect(screen.getByText('learn.example.org/pine-school')).toBeTruthy();
  await send();
  expect(create).toHaveBeenLastCalledWith({
    name: 'Pine School',
    slug: 'pine-school',
  });
});

it('says beside the address that it is taken, and keeps what was typed', async () => {
  create.mockResolvedValue({ ok: false, why: 'taken' });
  show();
  await fill();
  await send();
  expect((await screen.findByRole('alert')).textContent).toContain('This address is taken');
  expect(field(/Company name/).value).toBe('Pine School');
});

it('goes on from what sign-up could not make, with the reason', async () => {
  create.mockResolvedValue({ ok: false, why: 'failed' });
  show({ name: 'Birch Bay', slug: 'birch-bay', why: 'taken' });
  expect(screen.getByRole('alert').textContent).toBe('This address is taken. Choose another one.');
  expect(field(/Company name/).value).toBe('Birch Bay');
  await userEvent.type(field(/Address/), '-2');
  expect(screen.queryByRole('alert')).toBeNull();
  await send();
  expect(create).toHaveBeenLastCalledWith({ name: 'Birch Bay', slug: 'birch-bay-2' });
});
