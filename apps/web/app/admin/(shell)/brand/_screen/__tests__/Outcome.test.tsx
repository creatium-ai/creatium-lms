import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { Outcome, type Message } from '../Outcome';

const scrollIntoView = vi.fn<(options?: boolean | ScrollIntoViewOptions) => void>();
const SAVED: Message = { tone: 'done', text: 'Saved.' };
const FAILED: Message = { tone: 'failed', text: 'It could not be saved.' };

beforeEach(() => {
  Element.prototype.scrollIntoView = scrollIntoView;
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it.each([
  ['status', SAVED],
  ['alert', FAILED],
] as const)('says how it ended as %s, and brings that into view', (role, message) => {
  renderInTheme(<Outcome message={message} />);
  expect(screen.getByRole(role).textContent).toBe(message.text);
  expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'nearest', behavior: 'instant' });
  expect(scrollIntoView.mock.contexts[0]).toBe(
    screen.getByText(message.text).closest('[data-brought-into-view]'),
  );
});

it('leaves the page where it is while there is nothing to say', () => {
  renderInTheme(<Outcome message={null} />);
  expect(scrollIntoView).not.toHaveBeenCalled();
});
