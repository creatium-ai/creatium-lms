import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { RemoveButton } from '../RemoveButton';

afterEach(cleanup);

const LABEL = 'Remove the Creator role from Sam Lee';
const QUESTION = {
  title: 'Take the Creator role from Sam Lee?',
  message: 'M',
  confirm: 'Remove role',
};
const show = (onRemove: () => Promise<void>, loading = false) =>
  renderInTheme(
    <RemoveButton label={LABEL} question={QUESTION} loading={loading} onRemove={onRemove} />,
  );
const answer = (name: string) =>
  userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name }));

describe('Remove on a row of role holders', () => {
  it('is small for a wide page and a thumb high for a narrow one', () => {
    show(vi.fn());

    const drawn = screen.getAllByRole('button', { name: LABEL, hidden: true });

    expect(drawn.map((button) => getComputedStyle(button).height)).toEqual(['32px', '48px']);
  });

  it('asks first, removes once after a yes, and closes when that is over', async () => {
    let finish: () => void = () => undefined;
    const onRemove = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    show(onRemove);

    await userEvent.click(screen.getByRole('button', { name: LABEL }));
    expect(screen.getByRole('alertdialog', { name: QUESTION.title })).toBeTruthy();
    expect(onRemove).not.toHaveBeenCalled();

    await answer('Remove role');
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    finish();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('confirms the removal that was presented when the dialog opened', async () => {
    const original = vi.fn(async () => undefined);
    const replacement = vi.fn(async () => undefined);
    const { rerender } = show(original);
    await userEvent.click(screen.getByRole('button', { name: LABEL }));

    rerender(
      <RemoveButton label={LABEL} question={QUESTION} loading={false} onRemove={replacement} />,
    );
    await answer('Remove role');

    expect(original).toHaveBeenCalledOnce();
    expect(replacement).not.toHaveBeenCalled();
  });

  it('removes nothing after Cancel, and leaves the focus where it was', async () => {
    const onRemove = vi.fn(() => Promise.resolve());
    show(onRemove);

    await userEvent.click(screen.getByRole('button', { name: LABEL }));
    await answer('Cancel');

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(onRemove).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: LABEL }));
  });
});
