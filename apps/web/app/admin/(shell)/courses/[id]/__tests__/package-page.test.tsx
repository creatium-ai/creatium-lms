import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { aCourse, anAddedPackage, COURSE_ID } from '../../../../../../test/courses';
import { signedInAs } from '../../../../../../test/me';
import { anItem, theModules } from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import type * as Modules from '../../../../../_api/course-modules';
import { fetchModules, type ModulesResult } from '../../../../../_api/course-modules';
import { loadMe } from '../../../../../_api/me';
import { loadCourseView } from '../../_course/load';
import { lookAt } from '../../_package/look';
import { sendPackage } from '../../_package/send';
import PackagePage from '../package/page';

// Which package a course plays is a read of its own. When it fails, nobody knows what an upload
// would replace.

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/' }));
vi.mock('../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../_api/course-modules', async (original) => ({
  ...(await original<typeof Modules>()),
  fetchModules: vi.fn(),
}));
vi.mock('../../_actions/actions', () => ({}));
vi.mock('../../_course/load', () => ({ loadCourseView: vi.fn() }));
vi.mock('../../_package/look', () => ({ lookAt: vi.fn() }));
vi.mock('../../_package/send', () => ({ sendPackage: vi.fn() }));

const THEIRS = {
  id: '77777777-7777-4777-8777-777777777702',
  title: 'Height, second edition',
  createdAt: '2026-12-22T10:00:00.000Z',
};
const NETWORK: ModulesResult = { ok: false, kind: 'unavailable', reason: 'network' };

/** A course that is one part, with or without word of its package. */
function onePart(changes = {}): ModulesResult {
  const lesson = anItem(1, 'Data safety', { content: { kind: 'scorm' }, ...changes });
  const items = [{ ...lesson, id: COURSE_ID }];
  return { ok: true, data: theModules({ modules: [{ id: COURSE_ID, title: null, items }] }) };
}

const page = () => PackagePage({ params: Promise.resolve({ id: COURSE_ID }) });
const picker = () => document.querySelector('input[type="file"]');
const retry = () => screen.queryByRole('button', { name: 'Try again' });

/** The package the upload says it saw. */
async function seenBy(input: Element | null): Promise<string | null | undefined> {
  const file = new File(['x'], 'mine.zip', { type: 'application/zip' });
  fireEvent.change(input as Element, { target: { files: [file] } });
  await waitFor(() => expect(sendPackage).toHaveBeenCalledOnce());
  return vi.mocked(sendPackage).mock.calls[0]?.[0].seen;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(loadMe).mockResolvedValue(signedInAs('admin'));
  const course = aCourse({ content: { kind: 'scorm' } });
  vi.mocked(loadCourseView).mockResolvedValue({ kind: 'course', course });
  vi.mocked(lookAt).mockResolvedValue({ ok: true, kind: 'scorm' });
  vi.mocked(sendPackage).mockResolvedValue({ ok: true, added: anAddedPackage() });
});
afterEach(cleanup);

it.each<[string, ModulesResult]>([
  ['the API does not answer', NETWORK],
  ['the API fails', { ok: false, kind: 'error', requestId: 'req-1' }],
  ['the answer cannot be read', { ok: false, kind: 'unreadable', requestId: 'req-1' }],
])('takes no file while it is not known what it would replace: %s', async (_why, answer) => {
  vi.mocked(fetchModules).mockResolvedValue(answer);
  renderInTheme(await page());
  expect(picker()).toBeNull();
  fireEvent.click(retry() as HTMLElement);
  expect(router.refresh).toHaveBeenCalledOnce();
});

it('names the package of somebody else once it could be read', async () => {
  vi.mocked(fetchModules)
    .mockResolvedValueOnce(NETWORK)
    .mockResolvedValue(onePart({ package: THEIRS }));
  const { rerender } = renderInTheme(await page());
  rerender(await page());
  expect(retry()).toBeNull();
  expect(await seenBy(picker())).toBe(THEIRS.id);
});

it.each<[string, ModulesResult]>([
  ['does not say which package it is', onePart()],
  ['has no modules', { ok: false, kind: 'not_found' }],
])('goes on without a comparison where an older API %s', async (_what, answer) => {
  vi.mocked(fetchModules).mockResolvedValue(answer);
  renderInTheme(await page());
  expect(await seenBy(picker())).toBeUndefined();
});

it('keeps an upload that is done, also when a later read fails', async () => {
  vi.mocked(fetchModules)
    .mockResolvedValueOnce(onePart({ package: null }))
    .mockResolvedValue(NETWORK);
  const { rerender } = renderInTheme(await page());
  expect(await seenBy(picker())).toBeNull();
  const done = 'The package is in the course';
  await screen.findByRole('heading', { name: done });
  rerender(await page());
  expect(screen.getByRole('heading', { name: done })).toBeTruthy();
});
