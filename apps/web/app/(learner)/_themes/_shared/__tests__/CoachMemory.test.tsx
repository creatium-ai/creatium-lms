import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../test/render';
import { deleteCoachMemory, switchCoachMemory } from '../../../_client/coach-memory';
import { LOOK as PAPER } from '../../paper/look';
import { LOOK as ROOM } from '../../studio/look';
import { CoachMemory as Shared } from '../CoachMemory';
import { withLook } from '../look';

vi.mock('../../../_client/coach-memory', () => ({
  deleteCoachMemory: vi.fn(),
  switchCoachMemory: vi.fn(),
}));

const answer = (isOn: boolean) => ({ ok: true as const, data: { available: true, isOn } });
const button = (name: string, within_ = screen.getByRole('region')) =>
  within(within_).getByRole('button', { name });
const press = (target: HTMLElement) => act(async () => void fireEvent.click(target));
const confirm = (name: string) => press(button(name, screen.getByRole('alertdialog')));

beforeEach(() => {
  vi.mocked(switchCoachMemory).mockReset();
  vi.mocked(deleteCoachMemory).mockReset().mockResolvedValue(answer(true));
});
afterEach(cleanup);

describe.each([
  ['paper', PAPER],
  ['studio', ROOM],
])('what coaches remember, in %s', (_, look) => {
  const CoachMemory = withLook(look, Shared);
  const show = (isOn = true) => renderInTheme(<CoachMemory current={{ available: true, isOn }} />);

  it('is turned off after a question, and on again without one', async () => {
    vi.mocked(switchCoachMemory)
      .mockResolvedValueOnce(answer(false))
      .mockResolvedValueOnce(answer(true));
    show();
    expect(
      screen.getByText(
        /Coaches and roleplays.*five lessons.*summaries.*scores.*completed courses.*dates/,
      ),
    ).toBeTruthy();
    await press(button('Turn off'));
    expect(switchCoachMemory).not.toHaveBeenCalled();
    await confirm('Turn off');
    // While the question closes, it must not turn into the other one.
    expect(screen.queryByText('Delete your session notes?')).toBeNull();
    expect(switchCoachMemory).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole('status').textContent).toMatch(/deleted/);
    await press(button('Turn on'));
    expect(switchCoachMemory).toHaveBeenLastCalledWith(true);
  });

  it('allows deletion while memory is unavailable and hides the button afterward', async () => {
    const data = { available: false, isOn: true };
    vi.mocked(deleteCoachMemory).mockResolvedValue({ ok: true, data });
    renderInTheme(<CoachMemory current={{ ...data, hasNotes: true }} />);
    expect(screen.queryByText(/Turn off|Turn on/)).toBeNull();
    await press(button('Delete notes'));
    await confirm('Delete notes');
    expect(deleteCoachMemory).toHaveBeenCalledOnce();
    // The question may still be closing, so look only at the card.
    const card = within(screen.getByRole('region'));
    expect(card.queryByRole('button', { name: 'Delete notes' })).toBeNull();
    expect(screen.getByRole('status').textContent).toMatch(/Deleted/);
  });

  it('is deleted after a question, and stays on', async () => {
    show();
    await press(button('Delete notes'));
    expect(deleteCoachMemory).not.toHaveBeenCalled();
    await confirm('Delete notes');
    expect(deleteCoachMemory).toHaveBeenCalledOnce();
    expect(button('Turn off')).toBeTruthy();
  });

  it('says so when it did not work, and changes nothing', async () => {
    vi.mocked(switchCoachMemory).mockResolvedValue({
      ok: false,
      failure: { code: 'offline', status: 0, requestId: null },
    });
    show(false);
    await press(button('Turn on'));
    expect(screen.getByRole('alert').textContent).toMatch(/did not work/);
    expect(button('Turn on')).toBeTruthy();
  });
});
