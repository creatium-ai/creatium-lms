import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import { tellAnswer } from '../../../_cloud-file/answer';
import { HandBackFile } from '../HandBackFile';

vi.mock('../../../_cloud-file/answer', () => ({ tellAnswer: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('tells the page that waits, drops the code from the address, and closes', () => {
  const close = vi.spyOn(window, 'close').mockImplementation(() => undefined);
  window.history.replaceState(null, '', '/connections/return?state=file-1&code=secret');
  const answer = { state: 'file-1', code: 'secret', fileId: 'p1', refused: false };
  renderInTheme(<HandBackFile {...answer} />);
  expect(tellAnswer).toHaveBeenCalledWith(answer);
  expect(window.location.search).toBe('');
  expect(close).toHaveBeenCalled();
  // A browser may keep the window open.
  expect(screen.getByText(/You can close this window/)).toBeTruthy();
});
