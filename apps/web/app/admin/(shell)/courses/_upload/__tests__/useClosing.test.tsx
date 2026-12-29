import { act, cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { useClosing } from '../useClosing';

vi.mock('../browser', () => ({
  useCloseWarning: vi.fn(),
  useHeldBack: vi.fn(),
  useScreenOn: vi.fn(),
}));
afterEach(cleanup);

function Upload({ isSending }: { isSending: boolean }) {
  const words = { title: 'Stop?', message: 'It ends.' };
  const { question, close } = useClosing({ isSending, words, onClose: vi.fn() });
  return (
    <>
      <button onClick={close}>close</button>
      {question}
    </>
  );
}

it('does not ask about the next upload what was asked about the last', async () => {
  const { rerender } = renderInTheme(<Upload isSending />);
  act(() => screen.getByRole('button', { name: 'close' }).click());
  expect(screen.getByRole('alertdialog').textContent).toContain('Stop?');
  rerender(<Upload isSending={false} />);
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  rerender(<Upload isSending />);
  expect(screen.queryByRole('alertdialog')).toBeNull();
});
