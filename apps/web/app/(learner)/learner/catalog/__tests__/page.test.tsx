import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { revalidatePath } from 'next/cache';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../test/courses';
import { personWith, signedInAs } from '../../../../../test/me';
import { resetRequest } from '../../../../../test/next-headers';
import { resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { fetchCatalog, enrollInCourse } from '../../../../_api/course-catalog';
import { loadMe } from '../../../../_api/me';
import { THEMES } from '../../../_themes';
import { CATALOG_PATH, CATALOG_TITLE } from '../../../_ui/routes';
import LearnerLayout from '../../../layout';
import { enroll } from '../actions';
import CatalogPage from '../page';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../../../test/next-headers')).headersMock);
vi.mock('../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../_api/course-catalog', () => ({
  fetchCatalog: vi.fn(),
  enrollInCourse: vi.fn(),
}));

const offer = {
  id: COURSE_ID,
  title: 'Listening',
  description: null,
  category: null,
  coverPhoto: null,
};
const button = 'button';
const linkRole = 'link';
const enrollLabel = 'Enroll in Listening';
const menu = () => within(screen.getByRole('navigation', { name: 'Main' }));
const catalog = () => menu().queryByRole(linkRole, { name: CATALOG_TITLE });
const open = async () => renderInTheme(await LearnerLayout({ children: await CatalogPage({}) }));
const listed = (available: boolean, courses: (typeof offer)[] = []) =>
  vi.mocked(fetchCatalog).mockResolvedValue({ ok: true, data: { available, courses } });

beforeEach(() => {
  resetRequest();
  resetNavigation(CATALOG_PATH);
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: { ...personWith(), hasCatalog: true } });
  vi.mocked(fetchCatalog).mockReset();
  vi.mocked(enrollInCourse).mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

it.each(THEMES)('links the $id menu only when the company offers courses', async ({ id }) => {
  vi.stubEnv('LEARNER_THEME', id);
  vi.mocked(loadMe).mockResolvedValue(signedInAs());
  listed(false);
  await open();
  expect(catalog()).toBeNull();
  expect(fetchCatalog).toHaveBeenCalledOnce();
  cleanup();
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: { ...personWith(), hasCatalog: true } });
  listed(true);
  await open();
  expect(catalog()?.getAttribute('aria-current')).toBe('page');
  expect(catalog()?.getAttribute('href')).toBe('/learner/catalog');
  expect(screen.getByText('No new courses are available.')).toBeTruthy();
});

it.each(THEMES)('enrolls from $id and opens the new course', async ({ id }) => {
  vi.stubEnv('LEARNER_THEME', id);
  listed(true, [offer]);
  vi.mocked(enrollInCourse).mockResolvedValue({ ok: true, data: { status: 'joined' } });
  await open();
  fireEvent.click(screen.getByRole(button, { name: enrollLabel }));
  const link = await screen.findByRole(linkRole, { name: 'Open course' });
  expect(link.getAttribute('href')).toBe('/courses/' + COURSE_ID);
  expect(enrollInCourse).toHaveBeenCalledWith(COURSE_ID);
  expect(revalidatePath).not.toHaveBeenCalled();
});

it.each([
  ['unauthenticated', 401, 'Sign in'],
  ['company_changed', 409, 'Reload this page'],
  ['deactivated', 403, 'Sign out'],
] as const)('offers the next step after %s during enrollment', async (code, status, name) => {
  listed(true, [offer]);
  vi.mocked(enrollInCourse).mockResolvedValue({
    ok: false,
    failure: { code, status, requestId: null },
  });
  await open();
  fireEvent.click(screen.getByRole(button, { name: enrollLabel }));
  const message = within(await screen.findByRole('alert'));
  expect(message.getByRole(button, { name })).toBeTruthy();
  expect(screen.queryByRole(button, { name: enrollLabel })).toBeNull();
  expect(message.queryByText(/try again/i)).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole('alert'));
});

it('says that the company closed, with nothing to press', async () => {
  listed(true, [offer]);
  vi.mocked(enrollInCourse).mockResolvedValue({
    ok: false,
    failure: { code: 'company_closed', status: 403, requestId: null },
  });
  await open();
  fireEvent.click(screen.getByRole(button, { name: enrollLabel }));
  const message = within(await screen.findByRole('alert'));
  expect(message.getByText('This LMS is closed.')).toBeTruthy();
  expect(message.queryByRole(button)).toBeNull();
});

it('reads the page anew after an email address was confirmed', async () => {
  const reload = vi.fn();
  vi.stubGlobal('location', { ...window.location, reload });
  listed(true, [offer]);
  vi.mocked(enrollInCourse).mockResolvedValue({
    ok: false,
    failure: { code: 'email_not_verified', status: 403, requestId: null },
  });
  await open();
  fireEvent.click(screen.getByRole(button, { name: enrollLabel }));
  const message = within(await screen.findByRole('alert'));
  fireEvent.click(message.getByRole(button, { name: /try again/i }));
  expect(reload).toHaveBeenCalledOnce();
  vi.unstubAllGlobals();
});

it('keeps the menu link when the course list fails', async () => {
  vi.mocked(fetchCatalog).mockResolvedValue({
    ok: false,
    failure: { code: 'unreachable', status: 0, requestId: null },
  });
  await open();
  expect(catalog()).toBeTruthy();
  expect(menu().getByRole(linkRole, { name: 'Courses' })).toBeTruthy();
  expect(screen.getByText('We could not reach the server')).toBeTruthy();
});

it('rejects a bad id and treats lost access as unavailable', async () => {
  expect(await enroll('../other')).toBe('unavailable');
  expect(enrollInCourse).not.toHaveBeenCalled();
  vi.mocked(enrollInCourse).mockResolvedValue({
    ok: false,
    failure: { code: 'not_found', status: 404, requestId: null },
  });
  expect(await enroll(COURSE_ID)).toBe('unavailable');
});
