import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { ChangeDates, type ChangeDatesProps } from '../ChangeDates';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const JAN = '2999-01-14T23:59:59.000Z';
const FEB = '2999-02-14T23:59:59.000Z';
const NONE = { kind: 'none' } as const;

const send = vi.fn<ChangeDatesProps['send']>();
const onSaved = vi.fn();
const onClose = vi.fn();
const form = (props: Partial<ChangeDatesProps> = {}) => (
  <ChangeDates
    name="Grace Mbeki"
    due={NONE}
    endsAt={null}
    send={send}
    onSaved={onSaved}
    onClose={onClose}
    {...props}
  />
);
const show = (props?: Partial<ChangeDatesProps>) => renderInTheme(form(props));
const theEnd = () => screen.getByRole('checkbox', { name: 'Access ends' });
const lastDay = () => screen.getByLabelText('Last day of access');
const fill = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));

beforeEach(() => {
  send.mockResolvedValue({ kind: 'done' });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('the dates of one person', () => {
  it('sends the end alone when only the end is set', async () => {
    show();
    fireEvent.click(theEnd());
    expect(screen.getByText('They can open lessons until the end of this day.')).toBeTruthy();
    fill(lastDay(), '2999-01-14');
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(send).toHaveBeenCalledWith({ endsAt: JAN, endsAtWas: null });
  });

  it('closes without a call when nothing was touched', () => {
    show({ endsAt: JAN });
    save();
    expect(onClose).toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('goes by what it opened with while the page gets fresh data', async () => {
    const view = show({ endsAt: JAN });
    view.rerender(form({ endsAt: FEB }));
    fill(lastDay(), '2999-03-14');
    save();
    await waitFor(() => expect(send).toHaveBeenCalled());
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ endsAtWas: JAN }));
  });

  it('says that the end was changed meanwhile, stays open and fetches the page again', async () => {
    send.mockResolvedValue({ kind: 'moved' });
    show({ endsAt: JAN });
    fireEvent.click(theEnd());
    save();
    expect(await screen.findByText(/Someone else changed when access ends/)).toBeTruthy();
    expect(router.refresh).toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('keeps a due date past the end from being sent', () => {
    show({ endsAt: JAN });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Set a due date' }));
    fill(screen.getByLabelText('Due date'), '2999-02-14');
    save();
    expect(screen.getByText(/Move Access ends first/)).toBeTruthy();
    expect(send).not.toHaveBeenCalled();
  });

  it('is only about access where the due date comes from a rule', () => {
    show({ due: undefined });
    expect(screen.getByRole('dialog', { name: 'Access for Grace Mbeki' })).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: 'Set a due date' })).toBeNull();
    expect(theEnd()).toBeTruthy();
  });

  it('is the due date dialog of before with a server that has no end of access', () => {
    show({ endsAt: undefined });
    expect(screen.getByRole('dialog', { name: 'Due date for Grace Mbeki' })).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: 'Access ends' })).toBeNull();
  });
});
