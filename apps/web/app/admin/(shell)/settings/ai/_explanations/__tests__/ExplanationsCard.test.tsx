import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import { NOT_SAVED } from '../../_shared/use-saved-switch';
import { explanationsAction } from '../actions';
import { EXPLANATIONS_COPY as C, ExplanationsCard } from '../ExplanationsCard';

vi.mock('../actions', () => ({ explanationsAction: vi.fn() }));
const action = vi.mocked(explanationsAction);

const OFF = { forLearners: false, available: true };
const show = (changes = {}) =>
  renderInTheme(<ExplanationsCard settings={{ ...OFF, ...changes }} />);
const toggle = () => screen.getByRole<HTMLButtonElement>('switch', { name: C.label });
const isOn = () => toggle().getAttribute('aria-checked') === 'true';

beforeEach(() => {
  action.mockReset().mockResolvedValue('saved');
});
afterEach(cleanup);

it('says where the text goes and who pays, and is turned on', async () => {
  show();
  expect(isOn()).toBe(false);
  expect(screen.getByText(/own AI provider and uses its budget/)).toBeTruthy();
  await userEvent.click(toggle());
  expect(action).toHaveBeenCalledExactlyOnceWith(true);
  expect(isOn()).toBe(true);
});

it('goes back when it was not saved, and says so', async () => {
  action.mockResolvedValue('failed');
  show();
  await userEvent.click(toggle());
  expect(await screen.findByText(NOT_SAVED)).toBeTruthy();
  expect(isOn()).toBe(false);
});

it('cannot be turned on without a provider, but can always be turned off', async () => {
  show({ available: false });
  expect(toggle().disabled).toBe(true);
  expect(screen.getByText(C.noKey)).toBeTruthy();
  cleanup();
  show({ available: false, forLearners: true });
  await userEvent.click(toggle());
  expect(action).toHaveBeenCalledExactlyOnceWith(false);
});
