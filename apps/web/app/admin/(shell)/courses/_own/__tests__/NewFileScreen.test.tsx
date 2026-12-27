import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
import { addCourseAction } from '../../_actions/actions';
import { FIELD_ERRORS } from '../../_form/form-copy';
import { NewFileScreen } from '../NewFileScreen';
import { NEW_FILE_COPY as C } from '../copy';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions/actions', () => ({ addCourseAction: vi.fn() }));

const show = (kind: 'package' | 'video' = 'package') =>
  renderInTheme(<NewFileScreen kind={kind} />);
const next = () => userEvent.click(screen.getByRole('button', { name: C.next }));
const name = () => screen.getByRole<HTMLInputElement>('textbox', { name: /^Course name/ });

beforeEach(() => {
  resetNavigation('/admin/courses/library');
  vi.mocked(addCourseAction).mockReset().mockResolvedValue({ kind: 'saved', id: 'c1' });
});
afterEach(cleanup);

it.each(['package', 'video'] as const)(
  'names a %s first, then goes on to its upload',
  async (kind) => {
    show(kind);
    await userEvent.type(name(), 'Working at height');
    await next();
    expect(addCourseAction).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Working at height', url: '' }),
    );
    await waitFor(() => expect(navigation.push).toHaveBeenCalledWith(`/admin/courses/c1/${kind}`));
  },
);

it('sends nothing without a name', async () => {
  show();
  await next();
  expect(screen.getByText(FIELD_ERRORS.titleNeeded)).toBeTruthy();
  expect(addCourseAction).not.toHaveBeenCalled();
});

it('keeps what was typed when it could not be saved', async () => {
  vi.mocked(addCourseAction).mockResolvedValue({ kind: 'conflict' });
  show();
  await userEvent.type(name(), 'Working at height');
  await next();
  expect(await screen.findByText(C.refused)).toBeTruthy();
  expect(name().value).toBe('Working at height');
});
