import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { signedInAs } from '../../../../../test/me';
import { resetRequest } from '../../../../../test/next-headers';
import { resetNavigation } from '../../../../../test/next-navigation';
import { learnerNote } from '../../../../../test/notes';
import { renderInTheme } from '../../../../../test/render';
import { loadMe } from '../../../../_api/me';
import { readMyNotes } from '../../../../_api/my-notes';
import NotesPage from '../page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../../../test/next-headers')).headersMock);
vi.mock('../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../_api/my-notes', () => ({ readMyNotes: vi.fn() }));

const heading = () => screen.getByRole('heading', { level: 1 }).textContent;
const open = async () => renderInTheme(await NotesPage({}));

beforeEach(() => {
  resetNavigation('/learner/notes');
  resetRequest();
  vi.mocked(loadMe).mockReset().mockResolvedValue(signedInAs());
  vi.mocked(readMyNotes)
    .mockReset()
    .mockResolvedValue({ ok: true, data: { items: [learnerNote()] } });
});
afterEach(cleanup);

it('has all notes of the person', async () => {
  await open();
  expect(heading()).toBe('My notes');
  expect(screen.getByText('Ask about the oven')).toBeTruthy();
});

it('reads nothing for somebody who is signed out', async () => {
  vi.mocked(loadMe).mockResolvedValue({ kind: 'signed_out' });
  await open();
  expect(heading()).toBe('You are signed out');
  expect(readMyNotes).not.toHaveBeenCalled();
});

it('says why when they cannot be read', async () => {
  const failure = { code: 'internal', status: 500, requestId: null } as const;
  vi.mocked(readMyNotes).mockResolvedValue({ ok: false, failure });
  await open();
  expect(heading()).toBe('Something went wrong');
});
