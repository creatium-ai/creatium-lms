import { act, cleanup, fireEvent, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import type * as OldPageModule from '../../../../../_update/old-page';
import { WRITER_COPY as C } from '../write-copy';
import type * as WriterModule from '../Writer';

const script = vi.hoisted(() => ({ load: vi.fn<() => Promise<unknown>>() }));
vi.mock('../load-screen', () => ({ loadScreen: () => script.load() }));

const SCREEN = { default: ({ title }: { title: string }) => <p>Writing {title}</p> };
const props = { title: 'Welcome', pageId: null, onWritten: vi.fn(), onLeave: vi.fn() };

const updated = () => vi.importActual<typeof OldPageModule>('../../../../../_update/old-page');

async function open({ isOld = false } = {}) {
  // What was loaded once stays for good, so every test has a page of its own.
  vi.resetModules();
  if (isOld) {
    const page = await updated();
    page.markOld();
    page.closeNotice();
  }
  const { Writer } = await vi.importActual<typeof WriterModule>('../Writer');
  // The library's own way back reads the page again, so it hands back a promise.
  const onClose = vi.fn(async () => true);
  const { rerender } = renderInTheme(<Writer {...props} onClose={onClose} />);
  return Object.assign(onClose, {
    drawAgain: () => rerender(<Writer {...props} onClose={() => onClose()} />),
  });
}

beforeEach(() => void script.load.mockReset());
afterEach(cleanup);

it('opens the writing screen once its script is there', async () => {
  script.load.mockResolvedValue(SCREEN);
  await open();
  expect(await screen.findByText('Writing Welcome')).toBeTruthy();
});

it('asks again for a script that did not come, and stops there until the next press', async () => {
  script.load.mockRejectedValue(new Error('Failed to load chunk'));
  const onClose = await open();
  const again = await screen.findByRole('button', { name: C.again });
  expect(script.load).toHaveBeenCalledTimes(1);
  await act(async () => fireEvent.click(again));
  expect(script.load).toHaveBeenCalledTimes(2);
  script.load.mockResolvedValue(SCREEN);
  fireEvent.click(await screen.findByRole('button', { name: C.again }));
  expect(await screen.findByText('Writing Welcome')).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
});

it('goes back to the course when the page is from before an update, and the notice says why again', async () => {
  script.load.mockRejectedValue(new Error('Failed to load chunk'));
  const onClose = await open({ isOld: true });
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  const { useOldPage } = await updated();
  expect(renderHook(() => useOldPage()).result.current.isAsked).toBe(true);
  onClose.drawAgain();
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(script.load).toHaveBeenCalledTimes(1);
  expect(cleanup).not.toThrow();
});

it('returns to the course without reopening a dismissed notice for the same attempt', async () => {
  let rejectLoad!: (error: Error) => void;
  script.load.mockImplementation(
    () =>
      new Promise((_, reject) => {
        rejectLoad = reject;
      }),
  );
  const onClose = await open();
  const page = await updated();
  act(() => {
    page.markOld();
    page.closeNotice();
  });
  await act(async () => rejectLoad(new Error('Failed to load chunk')));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(page.isPageOld()).toBe(true);
  expect(renderHook(() => page.useOldPage()).result.current.isAsked).toBe(false);
});
