import type { Role } from '@open-lms/contracts';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../../../test/courses';
import { personWith } from '../../../../../../../../test/me';
import { renderInTheme } from '../../../../../../../../test/render';
import { loadMe } from '../../../../../../../_api/me';
import { GRADE_FILE_TITLE } from '../../../../../courses/_grade-file/copy';
import page from '../page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin/analytics',
}));
vi.mock('../../../../../../../_api/me', () => ({ loadMe: vi.fn() }));

async function open(role: Role, id: string = COURSE_ID) {
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: personWith(role) });
  renderInTheme(await page({ params: Promise.resolve({ id }) }));
}
const title = () => screen.queryByRole('heading', { name: GRADE_FILE_TITLE });
afterEach(cleanup);

it('takes a file from someone who may correct scores', async () => {
  await open('manager');
  expect(title()).toBeTruthy();
});

it.each([
  ['someone who only audits', 'auditor', COURSE_ID],
  ['an address that is no course', 'admin', 'nothing'],
] as const)('takes none from %s', async (_who, role, id) => {
  await open(role, id);
  expect(title()).toBeNull();
});
