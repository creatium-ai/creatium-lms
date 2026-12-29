import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../test/render';
import { Copyable, type CopyableProps } from '../Copyable';

const FAILED = 'Copy it by hand.';
const show = (changes: Partial<CopyableProps> = {}) =>
  renderInTheme(<Copyable value="a value" copy="Copy it" {...changes} />);
const press = () => fireEvent.click(screen.getByRole('button'));
const copyWith = (writeText: () => Promise<void>) =>
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a value to copy', () => {
  it('has its name over it only where it is given one', () => {
    show({ label: 'Address' });
    expect(screen.getByText('Address')).toBeTruthy();
    cleanup();
    const { container } = show();
    expect(container.textContent).toBe('a valueCopy it');
  });

  it('says how to copy it when the browser does not, until it does', async () => {
    const writeText = vi.fn(() => Promise.reject(new Error('not allowed')));
    copyWith(writeText);
    show({ failed: FAILED });
    expect(screen.queryByRole('alert')).toBeNull();
    press();
    expect((await screen.findByRole('alert')).textContent).toBe(FAILED);
    copyWith(() => Promise.resolve());
    press();
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('still tells its owner how the copying went', async () => {
    const events = { onCopied: vi.fn(), onError: vi.fn() };
    copyWith(() => Promise.reject(new Error('not allowed')));
    show({ failed: FAILED, ...events });
    press();
    await waitFor(() => expect(events.onError).toHaveBeenCalledTimes(1));
    copyWith(() => Promise.resolve());
    press();
    await waitFor(() => expect(events.onCopied).toHaveBeenCalledTimes(1));
  });
});
