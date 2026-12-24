import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import { FrameTheme, SameTheme } from '../same-theme';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

afterEach(() => {
  cleanup();
  refresh.mockReset();
});

const show = (frame: 'paper' | 'studio') =>
  renderInTheme(
    <FrameTheme value={frame}>
      <SameTheme id="studio">A page</SameTheme>
    </FrameTheme>,
  );

it('shows a page in the frame of its own theme', () => {
  show('studio');
  expect(screen.getByText('A page')).toBeTruthy();
  expect(refresh).not.toHaveBeenCalled();
});

it('asks for the new frame, and shows no mix, once another theme was picked', () => {
  show('paper');
  expect(screen.queryByText('A page')).toBeNull();
  expect(refresh).toHaveBeenCalledTimes(1);
});
