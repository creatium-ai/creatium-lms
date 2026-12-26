import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { datedName, useDataDownload } from '../useDownload';

const saved: string[] = [];
const send = vi.fn<typeof fetch>();

function Page() {
  const { busy, problem, run } = useDataDownload('/data');
  return (
    <>
      <button onClick={run}>{busy ? 'Busy' : 'Download'}</button>
      <p role="alert">{problem}</p>
    </>
  );
}
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const alertText = () => screen.getByRole('alert').textContent;

beforeEach(() => {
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
  click('Busy');
  answer(new Response('PK'));
  await waitFor(() => expect(saved).toEqual([datedName('personal-data', 'zip')]));
  expect(saved[0]).toMatch(/^personal-data-\d{4}-\d{2}-\d{2}\.zip$/);
  expect(send).toHaveBeenCalledTimes(1);
  await screen.findByRole('button', { name: 'Download' });
  expect(alertText()).toBe('');
});

it.each([
  [429, 'Too many downloads. Try again in a few minutes.'],
  [500, 'The file could not be made. Try again in a moment.'],
])('says it when the answer is %i, and lets one try again', async (status, words) => {
  send.mockResolvedValueOnce(new Response('{}', { status }));
  click('Download');
  await waitFor(() => expect(alertText()).toBe(words));
  expect(saved).toEqual([]);
  send.mockResolvedValueOnce(new Response('PK'));
  click('Download');
  await waitFor(() => expect(saved).toHaveLength(1));
  expect(alertText()).toBe('');
});

it('says it when nothing answers', async () => {
  send.mockRejectedValue(new TypeError('offline'));
  click('Download');
  await waitFor(() => expect(alertText()).toMatch(/could not be made/));
});
