// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../../test/courses';
import { moduleId, theModules } from '../../../../../../../test/modules';
import { renderInTheme } from '../../../../../../../test/render';
import {
  attachLibraryPackageAction,
  type AttachLibraryPackageAnswer,
} from '../../../_actions/attach-library-package';
import { PackagePicker } from '../PackagePicker';

vi.mock('../../../_actions/attach-library-package', () => ({
  attachLibraryPackageAction: vi.fn(),
}));

const target = { courseId: COURSE_ID, moduleId: moduleId(2), revision: 4, wasPublished: true };
const libraryItemId = moduleId(7);
const otherPackageId = moduleId(8);
const modules = theModules({ revision: 5 });
const send = vi.mocked(attachLibraryPackageAction);

beforeEach(() => {
  send.mockReset();
});
afterEach(cleanup);

const packageTrigger = () =>
  screen.getByRole('button', { name: /^Package (Choose|Safety|Service)$/ });

async function choose() {
  const load = vi.fn(async () => ({
    items: [
      { id: libraryItemId, title: 'Safety' },
      { id: otherPackageId, title: 'Service' },
    ],
    next: null,
  }));
  const onAttached = vi.fn();
  const onReview = vi.fn();
  const props = { target, load, onAttached, onReview };
  const { rerender } = renderInTheme(<PackagePicker {...props} />);
  const attach = screen.getByRole('button', { name: 'Attach package' });
  expect(attach).toHaveProperty('disabled', true);
  await userEvent.click(packageTrigger());
  await userEvent.click(await screen.findByRole('option', { name: 'Safety' }));
  return { attach, onAttached, onReview, rerender, props };
}

it('uses the reviewed revision and publication, and sends only once when pressed twice', async () => {
  let finish!: (result: AttachLibraryPackageAnswer) => void;
  send.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const { attach, onAttached } = await choose();
  fireEvent.click(attach);
  fireEvent.click(attach);
  expect(attach).toHaveProperty('disabled', true);
  expect(send).toHaveBeenCalledExactlyOnceWith(
    { courseId: target.courseId, moduleId: target.moduleId },
    { libraryItemId, revision: target.revision, wasPublished: target.wasPublished },
  );
  await act(async () => finish({ kind: 'attached', modules }));
  expect(onAttached).toHaveBeenCalledExactlyOnceWith(modules);
});

it('blocks replay after uncertainty and gives the author an explicit review action', async () => {
  send.mockResolvedValueOnce({ kind: 'uncertain', modules });
  const { attach, onAttached, onReview } = await choose();
  await userEvent.click(attach);
  expect((await screen.findByRole('alert')).textContent).toContain('may have been attached');
  expect(attach).toHaveProperty('disabled', true);
  await userEvent.click(screen.getByRole('button', { name: 'Review course' }));
  expect(onReview).toHaveBeenCalledExactlyOnceWith({ modules });
  expect(onAttached).not.toHaveBeenCalled();
  expect(send).toHaveBeenCalledOnce();
});

it('requires review after another author changes the modules', async () => {
  send.mockResolvedValueOnce({
    kind: 'refused',
    failure: { code: 'modules_changed', status: 409, requestId: null },
  });
  const { attach, onReview } = await choose();
  await userEvent.click(attach);
  expect((await screen.findByRole('alert')).textContent).toContain('The course changed');
  expect(attach).toHaveProperty('disabled', true);
  await userEvent.click(screen.getByRole('button', { name: 'Review course' }));
  expect(onReview).toHaveBeenCalledExactlyOnceWith({ modules: null });
  expect(send).toHaveBeenCalledOnce();
});

it.each([
  [{ code: 'not_found', status: 404, requestId: null }, 'no longer available'],
  [{ code: 'package_refused', status: 422, requestId: null }, 'This package could not be attached'],
  [
    {
      code: 'package_refused',
      status: 422,
      requestId: null,
      paths: ['ordered_package_already_in_course'],
    },
    'This course has active or recently removed lessons from this SCORM package. Choose another package.',
  ],
] as const)(
  'allows another selection after %j without sending the old choice again',
  async (failure, message) => {
    send.mockResolvedValueOnce({
      kind: 'refused',
      failure: {
        code: failure.code,
        status: failure.status,
        requestId: null,
        ...('paths' in failure ? { paths: [...failure.paths] } : {}),
      },
    });
    send.mockResolvedValueOnce({ kind: 'attached', modules });
    const { attach, onAttached } = await choose();
    await userEvent.click(attach);
    expect((await screen.findByRole('alert')).textContent).toContain(message);
    expect(attach).toHaveProperty('disabled', true);
    expect(onAttached).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledOnce();
    await userEvent.click(packageTrigger());
    await userEvent.click(await screen.findByRole('option', { name: 'Service' }));
    await userEvent.click(attach);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith(
      { courseId: target.courseId, moduleId: target.moduleId },
      { libraryItemId: otherPackageId, revision: target.revision, wasPublished: true },
    );
    expect(onAttached).toHaveBeenCalledExactlyOnceWith(modules);
  },
);

it('does not apply a pending answer when the reviewed target has changed', async () => {
  let finish!: (result: AttachLibraryPackageAnswer) => void;
  send.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const { attach, onAttached, props, rerender } = await choose();
  fireEvent.click(attach);
  rerender(<PackagePicker {...props} target={{ ...target, moduleId: moduleId(3), revision: 8 }} />);
  await act(async () => finish({ kind: 'attached', modules }));
  expect(onAttached).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Attach package' })).toHaveProperty('disabled', true);
  expect(send).toHaveBeenCalledOnce();
});

it('offers an explicit course review when the package or module is gone', async () => {
  send.mockResolvedValueOnce({
    kind: 'refused',
    failure: { code: 'not_found', status: 404, requestId: null },
  });
  const { attach, onReview } = await choose();
  await userEvent.click(attach);
  expect((await screen.findByRole('alert')).textContent).toContain('review the course');
  expect(attach).toHaveProperty('disabled', true);
  await userEvent.click(screen.getByRole('button', { name: 'Review course' }));
  expect(onReview).toHaveBeenCalledExactlyOnceWith({ modules: null });
  expect(send).toHaveBeenCalledOnce();
});
