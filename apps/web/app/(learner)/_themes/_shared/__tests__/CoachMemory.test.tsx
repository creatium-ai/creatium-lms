import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../test/render';
import { deleteCoachMemory, switchCoachMemory } from '../../../_client/learner-api';
import * as paper from '../../paper/parts';
import * as studio from '../../studio/parts';

vi.mock('../../../_client/learner-api', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../../_client/learner-api')),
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
  ['paper', paper],
  ['studio', studio],
])('what coaches remember, in %s', (_, { CoachMemory }) => {
  const show = (isOn = true) => renderInTheme(<CoachMemory current={{ available: true, isOn }} />);

  it('is turned off after a question, and on again without one', async () => {
    vi.mocked(switchCoachMemory)
      .mockResolvedValueOnce(answer(false))
      .mockResolvedValueOnce(answer(true));
    show();
    expect(
      screen.getByText(/Coaches and roleplays know your last five lessons and scores/),
    ).toBeTruthy();
    await press(button('Turn off'));
    expect(switchCoachMemory).not.toHaveBeenCalled();
    await confirm('Turn off');
    expect(switchCoachMemory).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole('status').textContent).toMatch(/deleted/);
    await press(button('Turn on'));
    expect(switchCoachMemory).toHaveBeenLastCalledWith(true);
  });

  it('is deleted after a question, and stays on', async () => {
    show();
    await press(button('Delete it'));
    expect(deleteCoachMemory).not.toHaveBeenCalled();
    await confirm('Delete it');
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
