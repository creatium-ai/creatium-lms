import type { SaveModulesBody } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { savedModules, theModules } from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import { saveModulesAction } from '../../_actions/actions';
import { NEW_COPY } from '../../_new/new-copy';
import { lookAt } from '../../_package/look';
import { PACKAGE_COPY } from '../../_package/package-copy';
import { sendPackage } from '../../_package/send';
import { CONTENT_COPY as C } from '../content-copy';
import { ContentScreen } from '../ContentScreen';
import { EDITOR_COPY as E } from '../editor-copy';

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/' }));
vi.mock('../../_library/pick/actions', () => ({ findItemsAction: vi.fn() }));
vi.mock('../../_package/look', () => ({ lookAt: vi.fn() }));
vi.mock('../../_package/send', () => ({ sendPackage: vi.fn() }));
vi.mock('../../_actions/actions', () => ({
  readModulesAction: vi.fn(),
  saveModulesAction: vi.fn(),
}));

const PAGE = `/admin/courses/${COURSE_ID}`;
const page = (published: boolean) => (
  <ContentScreen
    course={{ id: COURSE_ID, title: 'Price talk', published }}
    owner="the person changing"
    view={{ kind: 'modules', modules: theModules() }}
  />
);
const show = (published: boolean) => renderInTheme(page(published));
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const name = () => screen.getByRole('textbox', { name: E.moduleName(1) }) as HTMLInputElement;
const rename = (title: string) => fireEvent.change(name(), { target: { value: title } });
const sent = () =>
  vi.mocked(saveModulesAction).mock.calls.map(([, body]) => body as SaveModulesBody);

beforeEach(() => {
  vi.resetAllMocks();
  window.sessionStorage.clear();
  vi.mocked(saveModulesAction).mockImplementation((_, body) =>
    Promise.resolve({ kind: 'modules', modules: savedModules(body as SaveModulesBody) }),
  );
});
afterEach(cleanup);

describe('a draft that someone else published while it was being changed', () => {
  const refusedOnce = async () => {
    vi.mocked(saveModulesAction).mockResolvedValueOnce({ kind: 'published_meanwhile' });
    show(false);
    expect(screen.queryByText(C.live)).toBeNull();
    rename('Before you start');
    await press(NEW_COPY.toPreview);
  };

  it('says so with the line of a published course, and keeps what was typed', async () => {
    await refusedOnce();

    expect(sent()).toMatchObject([{ revision: 4, wasPublished: false }]);
    expect(screen.getByRole('alert').textContent).toBe(C.publishedMeanwhile);
    expect(document.activeElement).toBe(screen.getByRole('alert'));
    expect(screen.getByText(C.live)).toBeTruthy();
    expect(name().value).toBe('Before you start');
    expect(router.push).not.toHaveBeenCalled();
  });

  it('is saved on purpose with the next press, as a published course is', async () => {
    await refusedOnce();
    expect(screen.queryByRole('button', { name: NEW_COPY.toPreview })).toBeNull();
    await press(C.save);

    expect(sent()[1]).toMatchObject({
      revision: 4,
      wasPublished: true,
      modules: [{ title: 'Before you start' }, {}],
    });
    expect(router.push).toHaveBeenCalledExactlyOnceWith(`${PAGE}?changed=1`);
  });
});

describe('a draft whose page is read again, and is published by then', () => {
  const file = new File(['zip'], 'height.zip', { type: 'application/zip' });
  const chooseFile = () =>
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });
  const said = () => screen.getByRole('dialog').textContent;
  const refusedAsDraft = async () => {
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(C.publishedMeanwhile));
    expect(sent()).toMatchObject([{ wasPublished: false }]);
  };

  beforeEach(() => {
    vi.mocked(lookAt).mockResolvedValue({ ok: true, kind: 'scorm' });
    vi.mocked(saveModulesAction).mockResolvedValueOnce({ kind: 'published_meanwhile' });
  });

  it.each([
    ['added', () => press(E.addItemTo('Practice')).then(() => press(/^SCORM or cmi5/))],
    [
      'replaced',
      async () => {
        await press(E.itemActions('Data safety'));
        await userEvent.click(await screen.findByRole('menuitem', { name: E.replace }));
      },
    ],
  ])('asks again when a package is %s in a dialog that was open', async (_how, openDialog) => {
    const { rerender } = show(false);
    rename('Before you start');
    await openDialog();
    expect(said()).toContain(E.packageSaves);

    rerender(page(true));
    chooseFile();

    await refusedAsDraft();
    expect(sendPackage).not.toHaveBeenCalled();
  });

  it('asks again when it is saved', async () => {
    const { rerender } = show(false);
    rename('Before you start');
    rerender(page(true));
    await press(NEW_COPY.toPreview);
    await refusedAsDraft();
  });

  it('says that learners get a package at once where nothing has to be saved first', async () => {
    const { rerender } = show(false);
    rerender(page(true));
    await press(E.addItemTo('Practice'));
    await press(/^SCORM or cmi5/);
    expect(said()).toContain(PACKAGE_COPY.published);
  });
});

it('a published course is saved as one', async () => {
  show(true);
  rename('Before you start');
  await press(C.save);
  expect(sent()).toMatchObject([{ wasPublished: true }]);
});
