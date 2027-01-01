import { act, cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../../test/courses';
import { anItem, moduleId, theModules } from '../../../../../../../test/modules';
import { renderInTheme } from '../../../../../../../test/render';
import type { CourseModules } from '../../../../../../_api/course-shape';
import type { AttachLibraryPackageAnswer } from '../../../_actions/attach-library-package';
import { PackagesStatus } from '../../../_package/PackagesStatus';
import { draftOf } from '../../draft';
import type { PackageHost, Ready } from '../../usePackageItem';
import { AddDialog } from '../AddDialog';
import { ADD_COPY as C, LIBRARY_PACKAGE as L, TITLE } from '../add-copy';

const action = vi.hoisted(() => ({ attachLibraryPackageAction: vi.fn() }));
vi.mock('../../../_actions/attach-library-package', () => action);
const pages = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('../../../_library/package-pick/load-packages', () => ({
  loadPackagesFor: () => pages.load,
}));

const PACKAGE = moduleId(7);
const stored = theModules({ revision: 4 });
const withLessons = (...titles: string[]): CourseModules => {
  const next = theModules({ revision: 5 });
  next.modules[1]!.items.push(...titles.map((title, at) => anItem(20 + at, title)));
  return next;
};
const spies = {
  ready: vi.fn<() => Promise<Ready>>(),
  take: vi.fn(),
  read: vi.fn(),
  refresh: vi.fn(),
  onPublished: vi.fn(),
  onInto: vi.fn(),
  onUploaded: vi.fn(),
  onClose: vi.fn(),
};

function Held({ isLive }: { isLive: boolean }) {
  const [course, setCourse] = useState(stored);
  const packages: PackageHost = {
    ...spies,
    note: null,
    isLive,
    take: (now) => {
      spies.take(now);
      setCourse(now);
    },
  };
  const draft = draftOf(course);
  const nothing = vi.fn();
  return (
    <AddDialog
      {...{ draft, packages }}
      module={draft[1]!}
      start="package"
      onSave={nothing}
      onRename={nothing}
      onWrite={nothing}
      onInto={spies.onInto}
      onUploaded={spies.onUploaded}
      onClose={spies.onClose}
      returnFocus={{ current: null }}
    />
  );
}

const show = ({ library = true, isLive = false } = {}) =>
  renderInTheme(
    <PackagesStatus takesPackages library={library}>
      <Held isLive={isLive} />
    </PackagesStatus>,
  );
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => userEvent.click(button(name));
const answers = (answer: AttachLibraryPackageAnswer) =>
  action.attachLibraryPackageAction.mockResolvedValueOnce(answer);

async function choose(): Promise<void> {
  await press(L.choose);
  await userEvent.click(await screen.findByRole('button', { name: /^Package Choose/ }));
  await userEvent.click(await screen.findByRole('option', { name: /· Safety ·/ }));
}

beforeEach(() => {
  vi.resetAllMocks();
  spies.ready.mockResolvedValue({ ok: true, courseId: COURSE_ID, saved: null, revision: 4 });
  pages.load.mockResolvedValue({
    items: [{ id: PACKAGE, title: 'Safety', createdAt: '2026-12-02T10:00:00Z' }],
    next: null,
  });
});
afterEach(cleanup);

it('is offered only where the library keeps packages', () => {
  show({ library: false });
  expect(button('Choose a file')).toBeTruthy();
  expect(screen.queryByRole('button', { name: L.choose })).toBeNull();
});

it('puts the lessons of the chosen package in the course as it was shown', async () => {
  const now = withLessons('Ladders', 'Harness');
  show({ isLive: true });
  await choose();
  expect(screen.queryByRole('button', { name: 'Choose a file' })).toBeNull();
  answers({ kind: 'attached', modules: now });
  await press('Attach package');

  expect(action.attachLibraryPackageAction).toHaveBeenCalledExactlyOnceWith(
    { courseId: COURSE_ID, moduleId: stored.modules[1]!.id },
    { libraryItemId: PACKAGE, revision: 4, wasPublished: true },
  );
  expect(spies.take).toHaveBeenCalledExactlyOnceWith(now);
  const [first, into, count] = spies.onUploaded.mock.calls[0]!;
  expect([first.title, into, count]).toEqual(['Ladders', 'Practice', 2]);
  expect(button('Choose a file')).toBeTruthy();
  expect(spies.onClose).not.toHaveBeenCalled();
});

it('saves what is not saved yet first, and adds to the module as it is stored then', async () => {
  const saved = theModules({ revision: 9 });
  spies.ready.mockResolvedValue({ ok: true, courseId: COURSE_ID, saved });
  show();
  await choose();
  expect(spies.take).toHaveBeenCalledExactlyOnceWith(saved);
  expect(spies.onInto).toHaveBeenCalledExactlyOnceWith(saved.modules[1]!.id);
  answers({ kind: 'attached', modules: withLessons('Ladders') });
  await press('Attach package');
  expect(action.attachLibraryPackageAction.mock.calls[0]![1]).toMatchObject({
    revision: 9,
    wasPublished: false,
  });
});

it('makes way for the reason when the course could not be saved', async () => {
  const tell = vi.fn();
  spies.ready.mockResolvedValue({ ok: false, tell });
  show();
  await press(L.choose);
  expect(spies.onClose).toHaveBeenCalledOnce();
  expect(tell).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name: 'Attach package' })).toBeNull();
});

it('goes back to the upload, and keeps the focus in the window both ways', async () => {
  show();
  await press(L.choose);
  expect(document.activeElement?.textContent).toBe(TITLE.package);
  await press(C.back);
  expect(document.activeElement?.textContent).toBe(TITLE.package);
  expect(button('Choose a file')).toBeTruthy();
  expect(button(L.choose)).toBeTruthy();
});

it('takes no file and does not go back while the course is saved first', async () => {
  let finish!: (ready: Ready) => void;
  spies.ready.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  show();
  await press(L.choose);
  expect(button('Choose a file')).toHaveProperty('disabled', true);
  expect(button(C.back)).toHaveProperty('disabled', true);
  await act(async () => finish({ ok: true, courseId: COURSE_ID, saved: null, revision: 4 }));
  expect(button('Attach package')).toBeTruthy();
  expect(button(C.back)).toHaveProperty('disabled', false);
});

it('cannot be closed while the answer is on its way', async () => {
  let finish!: (answer: AttachLibraryPackageAnswer) => void;
  action.attachLibraryPackageAction.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  show();
  await choose();
  await press('Attach package');
  expect(button('Cancel')).toHaveProperty('disabled', true);
  expect(button(C.back)).toHaveProperty('disabled', true);
  await userEvent.keyboard('{Escape}');
  expect(spies.onClose).not.toHaveBeenCalled();
  await act(async () => finish({ kind: 'attached', modules: withLessons('Ladders') }));
  expect(spies.onUploaded).toHaveBeenCalledOnce();
});

it.each([
  ['with the course that came along', theModules({ revision: 6 }), 0],
  ['and reads the course when none came along', null, 1],
] as const)('leads back to the course after a lost answer, %s', async (_name, modules, reads) => {
  const read = theModules({ revision: 7 });
  spies.read.mockResolvedValue(read);
  show();
  await choose();
  answers({ kind: 'uncertain', modules });
  await press('Attach package');
  await press('Review course');
  expect(spies.read).toHaveBeenCalledTimes(reads);
  expect(spies.take).toHaveBeenLastCalledWith(modules ?? read);
  expect(spies.onPublished).not.toHaveBeenCalled();
  expect(spies.onClose).toHaveBeenCalledOnce();
  expect(spies.onUploaded).not.toHaveBeenCalled();
});

it.each([
  ['publication confirmed', 'wasPublished', stored, 1],
  ['outline unavailable', 'wasPublished', null, 0],
  ['other conflict', 'revision', stored, 0],
] as const)(
  'reviews the course without resending the attachment: %s',
  async (_, path, outline, updates) => {
    spies.read.mockResolvedValue(outline);
    show();
    await choose();
    answers({
      kind: 'refused',
      failure: { code: 'conflict', status: 409, requestId: null, paths: [path] },
    });
    await press('Attach package');
    expect(spies.onPublished).not.toHaveBeenCalled();
    await press('Review course');
    expect(spies.read).toHaveBeenCalledExactlyOnceWith(COURSE_ID);
    expect(spies.take).toHaveBeenCalledTimes(outline ? 1 : 0);
    expect(spies.onPublished).toHaveBeenCalledTimes(updates);
    expect(action.attachLibraryPackageAction).toHaveBeenCalledOnce();
  },
);
