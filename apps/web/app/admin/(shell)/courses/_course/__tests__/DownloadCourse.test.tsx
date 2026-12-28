import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { leaveFor } from '../../../../../_lms/leave';
import { abilitiesOf } from '../abilities';
import { CourseScreen } from '../CourseScreen';
import { chooseCourseAction, openMore } from './course-menu';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/' }));
vi.mock('../../_actions/actions', () => ({}));
vi.mock('../../../../../_lms/leave', () => ({ leaveFor: vi.fn() }));

const COURSE = aCourse({ title: 'Fire safety' });
const show = (refusedFile: string | null = null, permissions = ['courses.manage']) =>
  renderInTheme(
    <CourseScreen
      view={{ kind: 'course', course: COURSE }}
      {...{ assigned: null, learners: null, mark: null, refusedFile }}
      abilities={abilitiesOf(permissions)}
    />,
  );
const ask = () => {
  show();
  fireEvent.click(screen.getByRole('tab', { name: /^Details/ }));
  chooseCourseAction('Download course');
  return within(screen.getByRole('alertdialog', { name: 'Download “Fire safety”?' }));
};

beforeEach(() => {
  vi.mocked(leaveFor).mockReset();
  window.history.pushState(null, '', '/admin/courses/x?download=1');
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('downloading a course from its page', () => {
  it('does not offer the download to someone who can read audit but cannot manage courses', () => {
    show(null, ['audit.read']);
    expect(openMore().getByRole('menuitem', { name: 'Audit log' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Download course' })).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(leaveFor).not.toHaveBeenCalled();
  });

  it('says first how large it can be, and that a key in an address goes along', () => {
    const dialog = ask();
    expect(dialog.getByText(/up to 512 MB/)).toBeTruthy();
    expect(dialog.getByText(/key or a password in it, so has the file/)).toBeTruthy();
    expect(dialog.getByText(/lessons that open an outside tool/)).toBeTruthy();
    expect(leaveFor).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
    expect(leaveFor).not.toHaveBeenCalled();
  });

  it('leaves the saving to the browser', () => {
    fireEvent.click(ask().getByRole('button', { name: 'Download' }));
    expect(leaveFor).toHaveBeenCalledExactlyOnceWith(`/admin-api/courses/${COURSE_ID}/file`);
    expect(screen.getByText(/Your browser saves the file/)).toBeTruthy();
  });

  it.each([
    ['payload_too_large', /too large for one file/],
    ['too_many_requests', /still running/],
    ['something_new', /could not be downloaded. Try again/],
  ])('says why there was none, once: %s', (code, words) => {
    show(code);
    expect(screen.getByText(words).closest('[role="alert"]')).toBeTruthy();
    expect(window.location.search).toBe('');
  });
});
