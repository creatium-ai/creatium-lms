import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import type { BrandView } from '../../../../../_api/brand';
import { STANDARD_LOOK } from '../../../../../_brand/palette';
import { changeLayoutAction } from '../actions';
import { LayoutField } from '../LayoutField';

vi.mock('../actions', () => ({ changeLayoutAction: vi.fn() }));
const action = vi.mocked(changeLayoutAction);

const DONE = { kind: 'done' as const, brand: {} as BrandView };
const show = () =>
  renderInTheme(
    <LayoutField theme="atlas" look={STANDARD_LOOK} own={null} standard="/ground.webp" />,
  );
const option = (group: string, name: string) =>
  within(screen.getByRole('group', { name: group })).getByRole('button', { name });
const isOn = (group: string, name: string) =>
  option(group, name).getAttribute('aria-pressed') === 'true';
const preview = () => screen.getByText('Listen first').closest<HTMLElement>('[style*="contents"]')!;

beforeEach(() => {
  action.mockReset().mockResolvedValue(DONE);
});
afterEach(cleanup);

it('starts from the standard choices, with nothing set on the learner pages', () => {
  show();
  expect(isOn('Behind the pages', 'Picture')).toBe(true);
  expect(isOn('Text in lessons', 'Standard')).toBe(true);
  expect(isOn('Line spacing in lessons', 'Standard')).toBe(true);
  expect(preview().getAttribute('style')).toBe('display: contents;');
});

it('shows a choice at once, and saves only that one', async () => {
  let answer = (_: typeof DONE) => undefined as void;
  action.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  show();
  fireEvent.click(option('Text in lessons', 'Large'));
  expect(preview().style.getPropertyValue('--lesson-scale')).toBe('1.15');
  await waitFor(() => expect(action).toHaveBeenCalledExactlyOnceWith({ text: 'large' }));
  expect(screen.getByRole('status').textContent).toBe('Saving');
  answer(DONE);
  await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Saved'));
});

it('goes back to what is saved when a choice was not, and says so', async () => {
  show();
  fireEvent.click(option('Line spacing in lessons', 'Roomy'));
  await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Saved'));
  action.mockResolvedValue({ kind: 'failed' });
  fireEvent.click(option('Behind the pages', 'Plain color'));
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Not saved'));
  expect(isOn('Behind the pages', 'Picture')).toBe(true);
  expect(isOn('Line spacing in lessons', 'Roomy')).toBe(true);
});
