import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { begin, poll } from '../choice-actions';
import { ChooseContent } from '../ChooseContent';

vi.mock('../choice-actions', () => ({ begin: vi.fn(), poll: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
function show(canChoose = true) {
  const onPick = vi.fn();
  renderInTheme(
    <ChooseContent id="tool" tools={[{ id: 'tool', name: 'Maps', canChoose }]} onPick={onPick} />,
  );
  return onPick;
}
const press = () => fireEvent.click(screen.getByRole('button', { name: 'Choose content' }));
it('only offers a registered picker', () => {
  show(false);
  expect(screen.queryByRole('button')).toBeNull();
});
it('explains a blocked window without making a choice', () => {
  vi.spyOn(window, 'open').mockReturnValue(null);
  const picked = show();
  press();
  expect(screen.getByRole('status').textContent).toContain('Allow pop-ups');
  expect(picked).not.toHaveBeenCalled();
});
function popup() {
  const close = vi.fn();
  const doc = document.implementation.createHTMLDocument();
  vi.spyOn(window, 'open').mockReturnValue({ document: doc, close } as unknown as Window);
  vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(() => undefined);
  vi.mocked(begin).mockResolvedValue({
    launchId: 'id',
    startKey: 'key',
    startUrl: 'https://lms.example.org/lti/start',
  });
  return close;
}
it('closes the popup on cancellation', () => {
  const close = popup();
  const picked = show();
  press();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel selection' }));
  expect(close).toHaveBeenCalled();
  expect(picked).not.toHaveBeenCalled();
});
it('returns only the title, address and server reference', async () => {
  const close = popup();
  const picked = show();
  const url = 'https://tool.example.org/maps';
  vi.mocked(poll).mockResolvedValue({ status: 'chosen', url, title: 'Maps' });
  press();
  await waitFor(() => expect(picked).toHaveBeenCalledWith({ choiceId: 'id', url, title: 'Maps' }), {
    timeout: 5000,
  });
  expect(close).toHaveBeenCalled();
});

it.each([
  ['empty', 'without any content'],
  ['error', 'reported a problem'],
  ['expired', 'ran out'],
] as const)('leaves the form alone on %s', async (status, text) => {
  popup();
  const picked = show();
  vi.mocked(poll).mockResolvedValue({ status });
  press();
  await waitFor(() => expect(screen.getByRole('status').textContent).toContain(text), {
    timeout: 5000,
  });
  expect(picked).not.toHaveBeenCalled();
});

it('keeps waiting when opener isolation makes the window look closed', async () => {
  popup();
  const picked = show();
  const url = 'https://tool.example.org/maps';
  vi.mocked(poll)
    .mockResolvedValueOnce({ status: 'waiting' })
    .mockResolvedValue({ status: 'chosen', title: 'Maps', url });
  press();
  const win = vi.mocked(window.open).mock.results.at(-1)!.value;
  await waitFor(() => expect(HTMLFormElement.prototype.submit).toHaveBeenCalled());
  win.closed = true;
  await waitFor(() => expect(screen.getByRole('status').textContent).toContain('If you closed'), {
    timeout: 5000,
  });
  expect(picked).not.toHaveBeenCalled();
  await waitFor(() => expect(picked).toHaveBeenCalledOnce(), { timeout: 10000 });
});
it('recovers from a rejected poll and a missing answer', async () => {
  popup();
  const picked = show();
  vi.mocked(poll)
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce(null)
    .mockResolvedValue({ status: 'chosen', title: 'Maps', url: 'https://tool.example.org/' });
  press();
  await waitFor(() => expect(picked).toHaveBeenCalledOnce(), { timeout: 10000 });
});
