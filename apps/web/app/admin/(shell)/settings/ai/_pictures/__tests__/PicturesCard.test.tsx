import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import { picturesAction } from '../actions';
import { PICTURES_COPY as C, PicturesCard } from '../PicturesCard';

vi.mock('../actions', () => ({ picturesAction: vi.fn() }));
const action = vi.mocked(picturesAction);

const OFF = { forNewCourses: false, available: true, perDay: 50 };
const show = (changes = {}) => renderInTheme(<PicturesCard settings={{ ...OFF, ...changes }} />);
const toggle = () => screen.getByRole<HTMLButtonElement>('switch', { name: C.label });
const isOn = () => toggle().getAttribute('aria-checked') === 'true';

beforeEach(() => {
  action.mockReset().mockResolvedValue('saved');
});
afterEach(cleanup);

it('says whose key it uses and how many there can be, and is turned on', async () => {
  show();
  expect(isOn()).toBe(false);
  expect(screen.getByText('Uses your OpenAI key. Up to 50 a day.')).toBeTruthy();
  await userEvent.click(toggle());
  expect(action).toHaveBeenCalledExactlyOnceWith(true);
  expect(isOn()).toBe(true);
});

it('goes back when it was not saved, and says so', async () => {
  action.mockResolvedValue('failed');
  show();
  await userEvent.click(toggle());
  expect(await screen.findByText(C.failed)).toBeTruthy();
  expect(isOn()).toBe(false);
});

it('cannot be turned on without a key, but can always be turned off', async () => {
  show({ available: false });
  expect(toggle().disabled).toBe(true);
  expect(screen.getByText(C.noKey)).toBeTruthy();
  cleanup();
  show({ available: false, forNewCourses: true });
  await userEvent.click(toggle());
  expect(action).toHaveBeenCalledExactlyOnceWith(false);
});
