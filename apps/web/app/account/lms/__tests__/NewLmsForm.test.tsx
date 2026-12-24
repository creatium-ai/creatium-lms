import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { AdminTheme } from '../../../admin/_look/AdminTheme';
import type { Created } from '../actions';
import { NewLmsForm } from '../NewLmsForm';

const create = vi.hoisted(() => vi.fn<(body: unknown) => Promise<Created>>());
vi.mock('../actions', () => ({ createLmsAction: create }));
vi.mock('../../../start/actions', () => ({ suggestAddress: () => Promise.resolve(null) }));

beforeEach(() => create.mockReset());

const show = () =>
  render(
    <AdminTheme look={null}>
      <NewLmsForm host="learn.example.org" />
    </AdminTheme>,
  );
const fill = async () => {
  await userEvent.type(screen.getByRole('textbox', { name: /Company name/ }), 'Pine School');
};
const send = () => userEvent.click(screen.getByRole('button', { name: 'Create LMS' }));

it('suggests the address from the name', async () => {
  create.mockResolvedValue({ ok: false, why: 'failed' });
  show();
  await fill();
  expect(screen.getByRole('textbox', { name: /Address/ })).toHaveValue('pine-school');
  expect(screen.getByText('learn.example.org/pine-school')).toBeVisible();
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
  expect(await screen.findByRole('alert')).toHaveTextContent('This address is taken');
  expect(screen.getByRole('textbox', { name: /Company name/ })).toHaveValue('Pine School');
});
