import { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../test/next-navigation';
import { datedName, useDataDownload } from '../useDownload';

vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);

const saved: string[] = [];
const send = vi.fn<typeof fetch>();

function Page() {
  const { busy, message, run } = useDataDownload('/data');
  return (
    <>
      <button onClick={run}>{busy ? 'Busy' : 'Download'}</button>
      <p role="status">{message}</p>
    </>
  );
}
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const statusText = () => screen.getByRole('status').textContent;

beforeEach(() => {
  resetNavigation();
  saved.length = 0;
  send.mockReset();
  vi.stubGlobal('fetch', send);
  URL.createObjectURL = () => 'blob:file';
  URL.revokeObjectURL = () => undefined;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push(this.download);
  });
  render(<Page />);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('saves the file under a name that says the day and nobody, and asks once', async () => {
  let answer: (response: Response) => void = () => undefined;
  send.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  click('Download');
  expect(statusText()).toBe('Preparing…');
  click('Busy');
  answer(new Response('PK'));
  await waitFor(() => expect(saved).toEqual([datedName('personal-data', 'zip')]));
  expect(saved[0]).toMatch(/^personal-data-\d{4}-\d{2}-\d{2}\.zip$/);
  expect(send).toHaveBeenCalledTimes(1);
  await screen.findByRole('button', { name: 'Download' });
  expect(statusText()).toBe('Download started.');
});

it('goes back through the sign-in check when the session ended', async () => {
  send.mockResolvedValueOnce(new Response(null, { status: 401 }));
  click('Download');
  await waitFor(() => expect(navigation.refresh).toHaveBeenCalledTimes(1));
  expect(statusText()).toBe('Your sign-in has changed. Reloading.');
  expect(saved).toEqual([]);
});

it.each([
  [403, 'You no longer have permission to do this.'],
  [413, 'There is too much data for one file. Ask whoever runs this LMS for a copy.'],
  [429, 'Too many downloads. Try again in a few minutes.'],
  [500, 'The file could not be made. Try again in a moment.'],
])('says it when the answer is %i, and lets one try again', async (status, words) => {
  send.mockResolvedValueOnce(new Response('{}', { status }));
  click('Download');
  await waitFor(() => expect(statusText()).toBe(words));
  expect(navigation.refresh).not.toHaveBeenCalled();
  expect(saved).toEqual([]);
  send.mockResolvedValueOnce(new Response('PK'));
  click('Download');
  await waitFor(() => expect(saved).toHaveLength(1));
  expect(statusText()).toBe('Download started.');
});

it('says it when nothing answers', async () => {
  send.mockRejectedValue(new TypeError('offline'));
  click('Download');
  await waitFor(() => expect(statusText()).toMatch(/could not be made/));
});

it('saves nothing when a 200 response breaks mid-file and lets the person retry', async () => {
  // jsdom provides Response but not the stream constructor.
  vi.stubGlobal('ReadableStream', NodeReadableStream);
  const interrupted = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('PK'));
    },
    pull(controller) {
      controller.error(new TypeError('Connection lost'));
    },
  });
  send.mockResolvedValueOnce(new Response(interrupted, { status: 200 }));
  click('Download');
  await waitFor(() => expect(statusText()).toMatch(/could not be made/));
  expect(saved).toEqual([]);
  expect(send).toHaveBeenCalledTimes(1);

  send.mockResolvedValueOnce(new Response('PK'));
  click('Download');
  await waitFor(() => expect(statusText()).toBe('Download started.'));
  expect(saved).toHaveLength(1);
  expect(send.mock.calls).toEqual([['/data'], ['/data']]);
});
