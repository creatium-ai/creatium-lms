import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, aPackageCourse } from '../../../../../../test/courses';
import { theModules } from '../../../../../../test/modules';
import { resetNavigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
import { Home } from '../../../../_ui/home';
import { CoursePanel } from '../../_course/CoursePanel';
import { AddChooser } from '../../_library/AddChooser';
import { draftOf, FIRST_DRAFT, type Draft } from '../../_modules/draft';
import { EDITOR_COPY as C } from '../../_modules/editor-copy';
import { ModulesEditor } from '../../_modules/ModulesEditor';
import { NewFileScreen } from '../../_own/NewFileScreen';
import { PACKAGE_COPY } from '../package-copy';
import { PackageScreen } from '../PackageScreen';
import { PackagesStatus } from '../PackagesStatus';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_library/pick/actions', () => ({
  findItemsAction: vi.fn().mockResolvedValue({ kind: 'found', items: [], next: null }),
}));
vi.mock('../../_actions/actions', () => ({ addCourseAction: vi.fn() }));
vi.mock('../../_cover/defaults', () => ({
  DEFAULT_PICTURES: [{ name: 'desk-forest', src: '/one.webp', shows: 'One' }],
}));

type Status = 'on' | 'off' | 'unknown';
const showing = (status: Status, page: ReactNode) =>
  renderInTheme(
    status === 'unknown' ? (
      page
    ) : (
      <PackagesStatus takesPackages={status === 'on'}>{page}</PackagesStatus>
    ),
  );
const host = { note: null, ready: vi.fn(), take: vi.fn(), read: vi.fn(), refresh: vi.fn() };
const editor = (draft: Draft) => (
  <ModulesEditor draft={draft} apply={vi.fn()} packages={host} busy={false} />
);
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const entries = () => screen.getAllByRole('menuitem').map((one) => one.textContent);

beforeEach(() => resetNavigation());
afterEach(cleanup);

const OFFERED: [Status, boolean][] = [
  ['on', true],
  ['off', false],
  ['unknown', true],
];

describe.each(OFFERED)('with packages %s', (status, isOffered) => {
  it(`adding a lesson ${isOffered ? 'offers' : 'leaves out'} a package`, async () => {
    showing(status, editor(FIRST_DRAFT));
    await press(C.addItemTo('Module 1'));
    expect(screen.getByRole('button', { name: /^Video/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^SCORM or cmi5/ }) !== null).toBe(isOffered);
  });

  it('an empty module names what can go in it', () => {
    showing(status, editor(FIRST_DRAFT));
    const text = isOffered ? 'Add a page, PDF, video or package.' : 'Add a page, PDF or video.';
    expect(screen.getByText(text)).toBeTruthy();
  });

  it('a package that is there stays, with a way to replace it only where that works', async () => {
    showing(status, editor(draftOf(theModules())));
    await press(C.itemActions('Data safety'));
    expect(entries().includes(C.replace)).toBe(isOffered);
    expect(entries()).toEqual(expect.arrayContaining([C.change, C.up, C.remove]));
  });

  it('the question before a package is removed says whether it can come back', async () => {
    showing(status, editor(draftOf(theModules())));
    await press(C.itemActions('Data safety'));
    await userEvent.click(screen.getByRole('menuitem', { name: C.remove }));
    const text = isOffered ? /upload its package again/ : /cannot be uploaded again/;
    expect(screen.getByText(text)).toBeTruthy();
  });

  it(`the library ${isOffered ? 'offers' : 'leaves out'} a package`, () => {
    const back = { current: null };
    showing(
      status,
      <AddChooser
        onKind={vi.fn()}
        onWrite={vi.fn()}
        onPackage={vi.fn()}
        onClose={vi.fn()}
        returnFocus={back}
      />,
    );
    expect(screen.getByRole('button', { name: 'Upload a video' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Upload a package' }) !== null).toBe(isOffered);
  });

  it.each([
    ['an empty course', aCourse({ content: null, published: false }), 'Upload a package'],
    ['a course that is a package', aPackageCourse('scorm'), 'Replace the package'],
  ])(`the page of %s ${isOffered ? 'links' : 'has no link'} to the upload`, (_, course, link) => {
    const props = { course, content: { kind: 'whole' }, state: 'published' } as const;
    showing(status, <CoursePanel {...props} />);
    expect(screen.getByRole('region', { name: 'Curriculum' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: link }) !== null).toBe(isOffered);
  });

  // Nothing links to these pages then, but a bookmark or an open tab still leads there.
  it.each([
    [
      'names a new one',
      <NewFileScreen key="new" kind="package" />,
      'Back to the library',
      '/admin/courses/library',
    ],
    [
      'uploads one',
      <PackageScreen
        key="up"
        course={{ id: 'c1', title: 'Safety', published: false, has: 'nothing' }}
      />,
      'Go to the course',
      '/admin/courses/c1',
    ],
  ])(
    `the page that %s ${isOffered ? 'works' : 'says that packages are off'}`,
    (_, page, back, href) => {
      showing(status, page);
      const isWorking =
        screen.queryByRole('button', { name: /^(Choose a file|Next: choose the file)$/ }) !== null;
      expect(isWorking).toBe(isOffered);
      expect(screen.queryByText(PACKAGE_COPY.offTitle) === null).toBe(isOffered);
      const link = screen.queryByRole('link', { name: back });
      expect(link?.getAttribute('href') ?? null).toBe(isOffered ? null : href);
    },
  );

  it('a video can be named either way', () => {
    showing(status, <NewFileScreen kind="video" />);
    expect(screen.getByRole('button', { name: 'Next: choose the file' })).toBeTruthy();
  });

  it('Home without courses names what one can be made from', () => {
    const paths = { coursesPath: '/admin/courses', analyticsPath: null };
    showing(status, <Home name="Priya Shah" courses={[]} audit={null} now={null} {...paths} />);
    const from = isOffered ? 'a link, a video or a package' : 'a link or a video';
    expect(screen.getByText(`Add a course from ${from}, and it shows here.`)).toBeTruthy();
  });
});
