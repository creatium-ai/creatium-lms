import type { SaveModulesBody } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useSyncExternalStore } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isMainButton, stepsShown } from '../../../../../../test/last-step';
import { renderInTheme } from '../../../../../../test/render';
import { aCourse, anAddedPackage } from '../../../../../../test/courses';
import { seenFormOf } from '../../_form/seen-form';
import { aFilm, anItem, savedModules, theModules, moduleId } from '../../../../../../test/modules';
import {
  addCourseAction,
  changeCourseAction,
  findUnansweredAction,
  publishCourseAction,
  readModulesAction,
  saveModulesAction,
  sendPictureAction,
} from '../../_actions/actions';
import type { SaveResult } from '../../_actions/change';
import { addCourse } from '../../_actions/add-course';
import { createCourse } from '../../../../../_api/courses';
import { shrink } from '../../../brand/_screen/shrink';
import { NOTHING_SHOWN } from '../../_copy/reasons';
import { COVER_COPY } from '../../_cover/cover-copy';
import { choicesOf, defaultPictureOf } from '../../_cover/picture';
import { EMPTY_FORM } from '../../_form/course-form';
import { FIELD_ERRORS } from '../../_form/form-copy';
import { ADD_COPY, ADD_LABEL, TITLE } from '../../_modules/_add/add-copy';
import { editOf, NEW_EDIT, withChange } from '../../_modules/edit';
import { EDITOR_COPY } from '../../_modules/editor-copy';
import { lookAt } from '../../_package/look';
import { PACKAGE_COPY } from '../../_package/package-copy';
import { sendPackage } from '../../_package/send';
import { WRITE_COPY } from '../../_write/write-copy';
import { keepCourse } from '../kept-course';
import { FIRST_COPY, NEW_COPY, STEP_NAME } from '../new-copy';
import { NewCourse } from '../NewCourse';

const router = { push: vi.fn() };
const moved = new Set<() => void>();
vi.mock('../../_library/pick/actions', () => ({
  findItemsAction: () => Promise.resolve({ kind: 'found', items: [], next: null }),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useSearchParams: () =>
    new URLSearchParams(
      useSyncExternalStore(
        (tell) => {
          moved.add(tell);
          return () => moved.delete(tell);
        },
        () => window.location.search,
      ),
    ),
}));
const PAGE_ID = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const calls = vi.hoisted(() => ({ read: vi.fn(), add: vi.fn(), save: vi.fn() }));
vi.mock('../../_write/pages-client', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_write/pages-client')),
  PAGE_CALLS: calls,
}));
const wait = vi.hoisted(() => ({ ms: 0 }));
vi.mock('../../../../_ui/double-tap', () => ({
  get DOUBLE_TAP_MS() {
    return wait.ms;
  },
}));
vi.mock('../../../brand/_screen/shrink', () => ({ shrink: vi.fn() }));
vi.mock('../../_package/look', () => ({ lookAt: vi.fn() }));
vi.mock('../../_package/send', () => ({ sendPackage: vi.fn() }));
vi.mock('../../../../../_api/courses', () => ({ createCourse: vi.fn() }));
vi.mock('../../_actions/actions', () => ({
  addCourseAction: vi.fn(),
  changeCourseAction: vi.fn(),
  findUnansweredAction: vi.fn(),
  publishCourseAction: vi.fn(),
  readModulesAction: vi.fn(),
  saveModulesAction: vi.fn(),
  sendPictureAction: vi.fn(),
}));

vi.mock('../../_cover/defaults', () => ({
  DEFAULT_PICTURES: [
    { name: 'two-people-plans', src: '/one.webp', shows: 'Photo one' },
    { name: 'desk-forest', src: '/two.webp', shows: 'Photo two' },
    { name: 'notebook-window', src: '/three.webp', shows: 'Photo three' },
    { name: 'team-table', src: '/four.webp', shows: 'Photo four' },
    { name: 'two-people-notes', src: '/five.webp', shows: 'Photo five' },
  ],
}));

const ID = '22222222-2222-4222-8222-222222222201';
// Whose course it is. The wizard only tells one owner from another.
const ADMIN = 'the person typing';
const PAGE = 'https://learn.example.org/price-talk';
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const noButton = (name: string | RegExp) =>
  expect(screen.queryByRole('button', { name })).toBeNull();
const field = (name: string) => screen.getByRole('textbox', { name: new RegExp(`^${name}`) });
const fill = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const press = (name: string | RegExp) => userEvent.click(button(name));
const title = () => screen.getByRole('heading', { level: 1 }).textContent;
/** A dialog that closes after a save is gone a moment before the page behind it can be found. */
const backOnThePage = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(title()).toBeTruthy();
  });

const go = { push: window.history.pushState, replace: window.history.replaceState };

/** Next.js tells the page about these two; here the test does. */
function tellThePage(): void {
  const told =
    (move: typeof go.push): typeof go.push =>
    (...args) => {
      move.apply(window.history, args);
      moved.forEach((tell) => tell());
    };
  window.history.pushState = told(go.push);
  window.history.replaceState = told(go.replace);
}

beforeEach(() => {
  vi.resetAllMocks();
  window.sessionStorage.clear();
  // The editor asks where its words are on the screen, and this page has no layout.
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  document.elementFromPoint = () => null;
  wait.ms = 0;
  tellThePage();
  go.replace.call(window.history, null, '', '/admin/courses/new');
  vi.mocked(lookAt).mockResolvedValue({ ok: true, kind: 'scorm' });
  vi.mocked(addCourseAction).mockResolvedValue({ kind: 'saved', id: ID });
  vi.mocked(changeCourseAction).mockResolvedValue({ kind: 'saved', id: ID });
  vi.mocked(publishCourseAction).mockResolvedValue({ kind: 'done', state: 'published' });
  vi.mocked(saveModulesAction).mockImplementation((_, body) =>
    Promise.resolve({ kind: 'modules', modules: savedModules(body as SaveModulesBody) }),
  );
});
afterEach(() => {
  cleanup();
  window.history.pushState = go.push;
  window.history.replaceState = go.replace;
});

async function toContent(): Promise<void> {
  renderInTheme(<NewCourse owner={ADMIN} />);
  fill('Course name', 'Price talk');
  await press(NEW_COPY.toContent);
}

/** The dialog for a new lesson, at what it is. */
const openDialog = async (tile: RegExp) => {
  // The first lesson is asked for by the page itself, and the next ones by its module.
  await press(/^(Add lesson to .*|Pick from library)$/);
  const inDialog = within(screen.getByRole('dialog'));
  const back = inDialog.queryByRole('button', { name: ADD_COPY.back });
  if (back) {
    await userEvent.click(back);
  }
  await userEvent.click(inDialog.getByRole('button', { name: tile }));
};

async function addPage(address = PAGE): Promise<void> {
  await openDialog(/^Web page/);
  fill('Link', address);
  await press(ADD_LABEL.link);
  await press(EDITOR_COPY.done);
}
const saved = () => vi.mocked(saveModulesAction).mock.calls.map(([, body]) => body);

const pickPackage = () => {
  const file = new File(['zip'], 'height.zip', { type: 'application/zip' });
  const picker = document.querySelector('input[type="file"]')!;
  fireEvent.change(picker, { target: { files: [file] } });
};

const choosePackage = async () => {
  await openDialog(/^SCORM, cmi5 or H5P/);
  pickPackage();
};

describe('the three steps of a new course', () => {
  function onlyOptional() {
    const item = { ...anItem(1, 'Guide', { optional: true }), id: null, key: 'new-2' };
    const home = NEW_EDIT.draft[0]!;
    const edit = withChange(NEW_EDIT, { do: 'add_item', home, item });
    keepCourse(ADMIN, { step: 'content', values: { ...EMPTY_FORM, title: 'Practice' }, edit });
    renderInTheme(<NewCourse owner={ADMIN} />);
  }

  it('keeps the author on Content until a lesson is required', async () => {
    onlyOptional();
    await press(NEW_COPY.toPreview);
    const focused = document.activeElement;
    expect(focused?.getAttribute('role')).toBe('alert');
    expect(focused?.textContent).toBe('Mark at least one lesson as required.');
    button(NEW_COPY.toPreview).focus();
    await press(NEW_COPY.toPreview);
    expect(document.activeElement).toBe(focused);
    noButton(NEW_COPY.publish);
    noButton(/^Save as draft/);
    expect(addCourseAction).not.toHaveBeenCalled();
    await addPage(`${PAGE}/practice`);
    await press(NEW_COPY.toPreview);
    expect(button(NEW_COPY.publish)).toBeTruthy();
  });

  it('shows in the preview what learners will see, without what is hidden', async () => {
    const [shown, hidden] = [anItem(1, 'Guide'), anItem(2, 'Not yet', { hidden: true })];
    const home = NEW_EDIT.draft[0]!;
    const edit = [shown, hidden].reduce(
      (now, item, at) =>
        withChange(now, {
          do: 'add_item',
          home,
          item: { ...item, id: null, key: `new-${at + 2}` },
        }),
      NEW_EDIT,
    );
    keepCourse(ADMIN, { step: 'content', values: { ...EMPTY_FORM, title: 'Practice' }, edit });
    renderInTheme(<NewCourse owner={ADMIN} />);
    expect(screen.getByText('Not yet')).toBeTruthy();
    await press(NEW_COPY.toPreview);
    expect(screen.getByText('Guide')).toBeTruthy();
    expect(screen.queryByText('Not yet')).toBeNull();
  });

  it('says that an upload needs a required lesson first', async () => {
    onlyOptional();
    await openDialog(/^SCORM, cmi5 or H5P/);
    expect(screen.getByRole('dialog').textContent).toContain(NEW_COPY.requiredFirst);
    pickPackage();
    await waitFor(() => expect(document.activeElement?.getAttribute('role')).toBe('alert'));
    expect(document.activeElement?.textContent).toBe('Mark at least one lesson as required.');
    expect(addCourseAction).not.toHaveBeenCalled();
    expect(sendPackage).not.toHaveBeenCalled();
  });

  it('offers the backup of a course in Moodle', () => {
    renderInTheme(<NewCourse owner={ADMIN} />);
    const link = screen.getByRole('link', { name: 'From Moodle' });
    expect(link.getAttribute('href')).toBe('/admin/courses/new/from-moodle');
  });

  it('offers a spreadsheet on the first step only', async () => {
    renderInTheme(<NewCourse owner={ADMIN} />);
    const link = screen.getByRole('link', { name: 'From a spreadsheet' });
    expect(link.getAttribute('href')).toBe('/admin/courses/new/from-spreadsheet');
    fill('Course name', 'Price talk');
    await press(NEW_COPY.toContent);
    expect(screen.queryByRole('link', { name: 'From a spreadsheet' })).toBeNull();
  });

  it('needs a name before the next step, and says so on the field', async () => {
    renderInTheme(<NewCourse owner={ADMIN} />);
    expect(title()).toBe(NEW_COPY.detailsTitle);
    await press(NEW_COPY.toContent);
    expect(screen.getByText(FIELD_ERRORS.titleNeeded)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(field('Course name')));
    await press('Review and publish');
    expect(title()).toBe(NEW_COPY.detailsTitle);
  });

  it('moves focus to the next step and keeps what was typed on the way back', async () => {
    await toContent();
    expect(title()).toBe(FIRST_COPY.title);
    expect(document.activeElement?.textContent).toBe(FIRST_COPY.title);
    expect(window.location.search).toBe('?step=content');
    await press(NEW_COPY.back);
    expect((field('Course name') as HTMLInputElement).value).toBe('Price talk');
  });

  it('starts at the first step when a reload lost what was typed', () => {
    go.replace.call(window.history, null, '', '/admin/courses/new?step=preview');
    renderInTheme(<NewCourse owner={ADMIN} />);
    expect(title()).toBe(NEW_COPY.detailsTitle);
    expect(window.location.search).toBe('');
  });

  it('follows the browser back to the step before', async () => {
    await toContent();
    act(() => {
      go.replace.call(window.history, null, '', '/admin/courses/new');
      moved.forEach((tell) => tell());
    });
    expect(title()).toBe(NEW_COPY.detailsTitle);
  });

  it('does not let the second half of a double tap skip a step', async () => {
    wait.ms = 60_000;
    await toContent();
    await press(NEW_COPY.back);
    expect(title()).toBe(FIRST_COPY.title);
    await addPage();
    await press(NEW_COPY.toPreview);
    expect(title()).toBe('Review and publish');
  });

  it('asks before leaving loses what was typed', async () => {
    renderInTheme(<NewCourse owner={ADMIN} />);
    fill('Course name', 'Price talk');
    await press(NEW_COPY.cancel);
    expect(router.push).not.toHaveBeenCalled();
    await press(NEW_COPY.leave);
    expect(router.push).toHaveBeenCalledWith('/admin/courses');
  });

  it('leaves at once when nothing was typed', async () => {
    renderInTheme(<NewCourse owner={ADMIN} />);
    await press(NEW_COPY.cancel);
    expect(router.push).toHaveBeenCalledWith('/admin/courses');
  });

  it.each([false, true])(
    'keeps the package draft and pending cover on the same course (pending: %s)',
    async (own) => {
      const added = anAddedPackage();
      const item = anItem(9, added.title, { content: { kind: 'scorm' } });
      const module = { id: moduleId(101), title: 'Untitled', items: [item] };
      const course = theModules({ courseId: ID, revision: 2, modules: [module] });
      vi.mocked(sendPackage).mockResolvedValue({
        ok: true,
        added,
        stored: { itemId: item.id, course },
      });
      if (own) {
        Element.prototype.scrollIntoView = vi.fn();
        const { container } = renderInTheme(<NewCourse owner={ADMIN} />);
        fill('Course name', 'Price talk');
        fireEvent.click(screen.getByRole('button', { name: COVER_COPY.changeLabel }));
        vi.mocked(shrink).mockResolvedValue({ contentType: 'image/png', data: 'AAAA' });
        await userEvent.upload(
          container.querySelector<HTMLInputElement>('input[type=file]')!,
          new File(['x'], 'own.png', { type: 'image/png' }),
        );
        await press(NEW_COPY.toContent);
      } else {
        await toContent();
      }
      await choosePackage();
      await screen.findByRole('heading', { name: PACKAGE_COPY.doneTitle });
      expect(vi.mocked(addCourseAction).mock.calls[0]?.[0]).toMatchObject({ url: '' });
      if (own) {
        expect(vi.mocked(addCourseAction).mock.calls[0]?.[3]).toBe(true);
        expect(sendPictureAction).not.toHaveBeenCalled();
        vi.mocked(sendPictureAction).mockResolvedValue({ kind: 'saved', id: ID });
      }
      const place = { kind: 'module', id: moduleId(101) };
      expect(vi.mocked(sendPackage).mock.calls[0]?.[0]).toMatchObject({
        courseId: ID,
        place,
        revision: 1,
        wasPublished: false,
      });
      await press(EDITOR_COPY.done);
      expect(button(EDITOR_COPY.itemActions(added.title))).toBeTruthy();
      await press(NEW_COPY.toPreview);
      await press(NEW_COPY.publish);
      await waitFor(() => expect(publishCourseAction).toHaveBeenCalledWith(ID, true, 2));
      // Asked for again under its key, and not written over.
      expect(addCourseAction).toHaveBeenCalledTimes(2);
      expect(changeCourseAction).not.toHaveBeenCalled();
      expect(saveModulesAction).toHaveBeenCalledTimes(1);
      expect(sendPictureAction).toHaveBeenCalledTimes(own ? 1 : 0);
    },
  );

  it('says that learners get a package at once after someone published the draft', async () => {
    vi.mocked(saveModulesAction).mockResolvedValueOnce({ kind: 'published_meanwhile' });
    await toContent();
    await choosePackage();
    await backOnThePage();
    await openDialog(/^SCORM, cmi5 or H5P/);
    expect(screen.getByRole('dialog').textContent).toContain(EDITOR_COPY.packageSavesLive);
  });

  it('checks for a required lesson before creating a draft for a package', async () => {
    vi.mocked(addCourseAction).mockResolvedValue({ kind: 'forbidden' });
    onlyOptional();
    await choosePackage();
    await backOnThePage();
    expect(addCourseAction).not.toHaveBeenCalled();
    expect(screen.getByText('Mark at least one lesson as required.')).toBeTruthy();
  });

  it('stays, and says so, when the draft for a package could not be saved', async () => {
    vi.mocked(addCourseAction).mockResolvedValue({ kind: 'forbidden' });
    await toContent();
    await choosePackage();
    await backOnThePage();
    expect((await screen.findByRole('alert')).textContent).toMatch(/no longer add courses/);
    expect(sendPackage).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe('a new course with nothing in it', () => {
  const dialog = () => screen.queryByRole('dialog');
  const asks = (name: string) => screen.getByRole('dialog', { name });
  const inDialog = (name: string | RegExp) =>
    within(screen.getByRole('dialog')).getByRole('button', { name });
  const remove = async (name: string) => {
    await press(EDITOR_COPY.itemActions(name));
    await userEvent.click(await screen.findByRole('menuitem', { name: EDITOR_COPY.remove }));
  };

  it.each([
    ['Video', 'Something to watch', TITLE.video],
    ['Coach', 'Someone to ask', TITLE.coach],
    ['Roleplay', 'A safe place to try', TITLE.roleplay],
    ['Web page', 'Something to read', TITLE.link],
  ])('asks for a link to a %s when its card is pressed', async (name, about, asked) => {
    await toContent();
    noButton(NEW_COPY.toPreview);
    noButton(EDITOR_COPY.newModule);
    // A card is called by all that is written on it, so it can be asked for by voice.
    button(`${name} ${about}`).focus();
    await userEvent.keyboard('{Enter}');
    expect(asks(asked)).toBeTruthy();
    expect(document.activeElement).toBe(field('Link'));
    // Every other kind is one step back.
    await userEvent.click(inDialog(ADD_COPY.back));
    expect(asks(ADD_COPY.ask)).toBeTruthy();
    expect(document.activeElement).toBe(inDialog(new RegExp(`^${name}`)));
    expect(document.querySelectorAll('[data-choice]')).toHaveLength(17);
  });

  it('opens the library, and nothing changes when it is closed again', async () => {
    await toContent();
    await press(FIRST_COPY.library);
    expect(asks(TITLE.library)).toBeTruthy();
    await press(EDITOR_COPY.cancel);
    expect(dialog()).toBeNull();
    expect(title()).toBe(FIRST_COPY.title);
    expect(document.activeElement).toBe(button(FIRST_COPY.library));
  });

  it('has focus on its first card after a page that was left without a word', async () => {
    await toContent();
    await press(FIRST_COPY.write);
    await screen.findByRole('dialog', { name: WRITE_COPY.screen }, { timeout: 30_000 });
    await userEvent.click(await screen.findByRole('button', { name: WRITE_COPY.done }));
    await waitFor(() => {
      expect(dialog()).toBeNull();
      expect(title()).toBe(FIRST_COPY.title);
      expect(document.activeElement).toBe(button(/^Video/));
    });
  }, 60_000);

  it('starts with a page that is written at once, and saves it with the course', async () => {
    calls.add.mockResolvedValue({ ok: true, data: { id: PAGE_ID, revision: 1 } });
    await toContent();
    await press(FIRST_COPY.write);
    const writer = { name: WRITE_COPY.screen };
    await screen.findByRole('dialog', writer, { timeout: 30_000 });
    const name = await screen.findByRole('textbox', { name: WRITE_COPY.title });
    await userEvent.type(name, 'Before the call');
    await press(WRITE_COPY.done);
    await waitFor(() => {
      expect(dialog()).toBeNull();
      expect(title()).toBe('Price talk');
    });
    // "Done" made the draft, with the page in it.
    expect(addCourseAction).toHaveBeenCalledOnce();
    expect(saved()).toHaveLength(1);
    calls.read.mockResolvedValue({
      ok: true,
      data: { id: PAGE_ID, revision: 1, doc: { type: 'doc', content: [] } },
    });
    await press(EDITOR_COPY.itemActions('Before the call'));
    await userEvent.click(await screen.findByRole('menuitem', { name: EDITOR_COPY.change }));
    const again = within(await screen.findByRole('dialog', writer));
    expect(await again.findByText('Saved')).toBeTruthy();
    await press(WRITE_COPY.done);
    await backOnThePage();
    await press(NEW_COPY.toPreview);
    await press(/^Save/);
    const item = { title: 'Before the call', content: { kind: 'page', pageId: PAGE_ID } };
    expect(saved()).toMatchObject([{ modules: [{ items: [item] }] }]);
  }, 60_000);

  it('shows its modules once a lesson is in, with the dialog open for the next', async () => {
    await toContent();
    await press(/^Coach/);
    fill('Link', PAGE);
    await press(ADD_LABEL.coach);
    expect(asks(TITLE.coach)).toBeTruthy();
    await press(EDITOR_COPY.done);
    expect(title()).toBe('Price talk');
    expect(button(EDITOR_COPY.newModule)).toBeTruthy();
    await press(NEW_COPY.toPreview);
    await press(/^Save/);
    const content = { kind: 'link', url: PAGE, activity: 'coach' };
    expect(saved()).toMatchObject([{ modules: [{ items: [{ content }] }] }]);
  });

  it('asks again, with focus on the question, when the last lesson is taken out', async () => {
    await toContent();
    await addPage();
    await remove('learn.example.org/price-talk');
    expect(title()).toBe(FIRST_COPY.title);
    await waitFor(() => expect(document.activeElement?.textContent).toBe(FIRST_COPY.title));
    expect(screen.getByText('learn.example.org/price-talk removed.')).toBeTruthy();
  });

  it('keeps a module that was given a name', async () => {
    await toContent();
    await addPage();
    fill('Name of module 1', 'The basics');
    await remove('learn.example.org/price-talk');
    expect(title()).toBe('Price talk');
    expect(screen.getByText(EDITOR_COPY.emptyTitle)).toBeTruthy();
  });
});

describe('the preview of a new course', () => {
  it('draws the picture the saved course will have in the list: the default one of its name', async () => {
    await toContent();
    await press(STEP_NAME.preview);
    const details = screen.getByRole('group', { name: 'Course details' });
    expect(details.querySelector('img')?.getAttribute('src')).toBe(defaultPictureOf('Price talk'));
  });
});

describe('saving a new course', () => {
  it('creates it, publishes it and goes to the page that says it is live', async () => {
    await toContent();
    await addPage();
    await press(NEW_COPY.toPreview);
    const details = within(screen.getByRole('group', { name: 'Course details' }));
    expect(details.getByRole('heading', { name: 'Price talk' })).toBeTruthy();
    const curriculum = within(screen.getByRole('region', { name: 'Curriculum' }));
    expect(curriculum.getByText('learn.example.org/price-talk')).toBeTruthy();
    expect(curriculum.getByRole('heading', { level: 3 }).textContent).toBe('Module 11 lesson');
    await press(/^Publish/);
    expect(addCourseAction).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Price talk' }),
      expect.any(String),
      [],
    );
    const content = { kind: 'link', url: PAGE, completionRule: 'on_confirm' };
    const item = { title: 'learn.example.org/price-talk', description: null, content };
    const modules = [{ title: 'Untitled', items: [item] }];
    expect(saved()).toEqual([{ revision: 0, modules, wasPublished: false }]);
    expect(publishCourseAction).toHaveBeenCalledWith(ID, true, 1);
    expect(router.push).toHaveBeenCalledWith(`/admin/courses/${ID}/published`);
  });

  it('can be saved as a draft with nothing in it, but not published', async () => {
    await toContent();
    await press(STEP_NAME.preview);
    expect(screen.getByText(NEW_COPY.needsContent)).toBeTruthy();
    noButton(/^Publish/);
    await press(/^Save/);
    expect(saveModulesAction).not.toHaveBeenCalled();
    expect(publishCourseAction).not.toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith(`/admin/courses/${ID}?added=1`);
  });

  it('leads to its content while nothing is in it, and does not count that step as done', async () => {
    await toContent();
    await press(STEP_NAME.preview);
    expect(stepsShown()).toEqual(['Details', '2Content', '3Review and publish']);
    expect(isMainButton('Add content')).toBe(true);
    expect(isMainButton(NEW_COPY.draft.full)).toBe(false);
    await press('Add content');
    expect(title()).toBe(FIRST_COPY.title);
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    await addPage();
    await press(NEW_COPY.toPreview);
    expect(stepsShown()).toEqual(['Details', 'Content', '3Review and publish']);
    noButton('Add content');
    expect(isMainButton(/^Publish/)).toBe(true);
  });

  it('asks for the length of a video before it can be published', async () => {
    await toContent();
    await openDialog(/^Video/);
    fill('Link', 'https://media.example.org/a.mp4');
    await press(ADD_LABEL.video);
    await press(EDITOR_COPY.done);
    await press(NEW_COPY.toPreview);
    expect(screen.getByText(NEW_COPY.needsLength)).toBeTruthy();
    noButton(/^Publish/);
    noButton('Add content');
    expect(isMainButton(NEW_COPY.draft.full)).toBe(true);
    expect(stepsShown()[1]).toBe('Content');
  });

  it('asks for a lesson that learners see before it can be published', () => {
    const item = { ...anItem(1, 'Guide', { hidden: true }), id: null, key: 'new-2' };
    const home = NEW_EDIT.draft[0]!;
    const edit = withChange(NEW_EDIT, { do: 'add_item', home, item });
    keepCourse(ADMIN, { step: 'preview', values: { ...EMPTY_FORM, title: 'Practice' }, edit });
    renderInTheme(<NewCourse owner={ADMIN} />);
    expect(screen.getByText(NOTHING_SHOWN)).toBeTruthy();
    noButton(/^Publish/);
  });

  it('leads to the draft when publishing fails, so nothing is created twice', async () => {
    vi.mocked(publishCourseAction).mockResolvedValue({ kind: 'unreachable' });
    await toContent();
    await addPage();
    await press(NEW_COPY.toPreview);
    await press(/^Publish/);
    expect(router.push).toHaveBeenCalledWith(`/admin/courses/${ID}/publish?kept=1`);
    await press(/^Publish/);
    expect(addCourseAction).toHaveBeenCalledTimes(1);
  });

  it('leads to another look when someone changed the lessons before it was published', async () => {
    vi.mocked(publishCourseAction).mockResolvedValue({ kind: 'modules_changed' });
    await toContent();
    await addPage();
    await press(NEW_COPY.toPreview);
    await press(/^Publish/);
    expect(router.push).toHaveBeenCalledWith(`/admin/courses/${ID}/publish?kept=changed`);
  });

  it('says that someone published it meanwhile, and saves on purpose with the next press', async () => {
    vi.mocked(saveModulesAction).mockResolvedValueOnce({ kind: 'published_meanwhile' });
    await toContent();
    await addPage();
    await press(NEW_COPY.toPreview);
    expect(screen.getByText('Draft', { exact: true })).toBeTruthy();
    await press(/^Save/);
    expect(screen.getByRole('alert').textContent).toMatch(/published this course in the meantime/);
    expect(screen.getByRole('alert').textContent).toContain(
      'The details were saved, but the lessons were not.',
    );
    const published = screen.getByText('Published', { exact: true });
    expect(
      within(screen.getByRole('alert')).getByRole('heading', { name: 'Published', level: 2 }),
    ).toBe(published);
    expect(
      within(screen.getByRole('group', { name: 'Course details' })).queryByText('Status', {
        exact: true,
      }),
    ).toBeNull();
    expect(screen.queryByText('Draft', { exact: true })).toBeNull();
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /^Publish/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Save as draft/ })).toBeNull();
    await press('Save live changes');
    expect(publishCourseAction).not.toHaveBeenCalled();
    expect(saved()).toMatchObject([{ wasPublished: false }, { wasPublished: true }]);
    expect(router.push).toHaveBeenCalledTimes(1);
  });

  it('shows the current draft title and retries against it only after another save', async () => {
    vi.mocked(saveModulesAction).mockResolvedValueOnce({ kind: 'forbidden' });
    const now = seenFormOf(
      aCourse({
        id: ID,
        title: 'Colleague title',
        description: 'Their notes',
        published: false,
        content: null,
      }),
    );
    vi.mocked(addCourseAction)
      .mockResolvedValueOnce({ kind: 'saved', id: ID })
      .mockResolvedValueOnce({ kind: 'changed_meanwhile', now });
    renderInTheme(<NewCourse owner={ADMIN} />);
    fill('Course name', 'Price talk');
    fill('Description', 'Original notes');
    await press(NEW_COPY.toContent);
    await addPage();
    await press(NEW_COPY.toPreview);
    await press(/^Save/);
    await press(NEW_COPY.editDetails);
    fill('Course name', 'My title');
    await press(NEW_COPY.toContent);
    await press(NEW_COPY.toPreview);
    await press(/^Save/);
    expect(screen.getByRole('alert').textContent).toContain('Colleague title');
    expect(changeCourseAction).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    await press(/^Save/);
    const calls = vi.mocked(changeCourseAction).mock.calls;
    expect(calls[0]?.[1]).toMatchObject({
      values: { title: 'My title', description: 'Their notes' },
      opened: { values: { title: 'Colleague title' } },
    });
    expect(calls[0]?.[1]).toMatchObject({ opened: { values: { description: 'Their notes' } } });
    expect(addCourseAction).toHaveBeenCalledTimes(2);
    expect(router.push).toHaveBeenCalledTimes(1);
  });

  it('says so before the details of the draft that is there go live, too', async () => {
    vi.mocked(saveModulesAction).mockResolvedValueOnce({ kind: 'forbidden' });
    const now = seenFormOf(
      aCourse({ id: ID, title: 'Price talk', published: false, content: null }),
    );
    vi.mocked(addCourseAction)
      .mockResolvedValueOnce({ kind: 'saved', id: ID })
      .mockResolvedValueOnce({ kind: 'changed_meanwhile', now });
    vi.mocked(changeCourseAction).mockResolvedValueOnce({ kind: 'published_meanwhile' });
    await toContent();
    await addPage();
    await press(NEW_COPY.toPreview);
    await press(/^Save/);
    await press(NEW_COPY.editDetails);
    fill('Course name', 'New title');
    await press(NEW_COPY.toContent);
    await press(NEW_COPY.toPreview);
    await press(/^Save/);
    expect(changeCourseAction).not.toHaveBeenCalled();
    await press(/^Save/);
    expect(screen.getByRole('alert').textContent).toMatch(/published this course in the meantime/);
    expect(saveModulesAction).toHaveBeenCalledTimes(1);
    await press(/^Save/);
    const sent = vi.mocked(changeCourseAction).mock.calls.map(([, input]) => input);
    expect(sent).toMatchObject([{ wasPublished: false }, { wasPublished: true }]);
    for (const input of sent) {
      expect(input).toMatchObject({
        values: { title: 'New title', coverPhoto: '' },
        shownCategory: '',
        opened: { values: { title: 'Price talk' } },
      });
    }
    expect(router.push).toHaveBeenCalledTimes(1);
  });

  it('says why it was not saved, and can be tried again', async () => {
    vi.mocked(addCourseAction).mockResolvedValueOnce({ kind: 'forbidden' });
    await toContent();
    await press(STEP_NAME.preview);
    await press(/^Save/);
    expect(screen.getByRole('alert').textContent).toMatch(/You can no longer add courses/);
    await press(/^Save/);
    expect(router.push).toHaveBeenCalledTimes(1);
  });

  it('warns that the course may be there already when no answer came', async () => {
    vi.mocked(addCourseAction).mockResolvedValueOnce({ kind: 'unreachable' });
    await toContent();
    await press(STEP_NAME.preview);
    await press(/^Save/);
    expect(screen.getByRole('alert').textContent).toMatch(/may already be in your list/);
    expect(screen.getByRole('link', { name: NEW_COPY.openCourses })).toHaveProperty(
      'target',
      '_blank',
    );
    await press(NEW_COPY.editDetails);
    fill('Course name', 'Price talk two');
    await press(NEW_COPY.toContent);
    await press(STEP_NAME.preview);
    expect(screen.getByRole('alert').textContent).toBe('');
  });

  it('goes on with the same course when only what is in it was not saved', async () => {
    vi.mocked(saveModulesAction).mockResolvedValueOnce({ kind: 'unreachable' });
    vi.mocked(readModulesAction).mockResolvedValue({
      kind: 'modules',
      modules: theModules({ revision: 0, modules: [] }),
    });
    await toContent();
    await addPage();
    await press(NEW_COPY.toPreview);
    await press(/^Save/);
    expect(screen.getByRole('alert').textContent).toMatch(/saved as a draft, but maybe not/);
    await press(/^Save/);
    // The course is asked for again under its key, so nothing is written over it unseen.
    expect(addCourseAction).toHaveBeenCalledTimes(2);
    expect(changeCourseAction).not.toHaveBeenCalled();
    expect(saved()).toHaveLength(2);
    expect(router.push).toHaveBeenCalledExactlyOnceWith(`/admin/courses/${ID}?added=1`);
  });

  const keys = () => vi.mocked(addCourseAction).mock.calls.map(([, key]) => key);

  function restoreUnanswered() {
    keepCourse(ADMIN, {
      step: 'preview',
      values: { ...EMPTY_FORM, title: 'Revised title' },
      edit: NEW_EDIT,
      sent: { title: 'Price talk', at: Date.now() - 1000 },
    });
    renderInTheme(<NewCourse owner={ADMIN} />);
  }

  it('finds the draft sent before retry keys were available and makes no second one', async () => {
    vi.mocked(findUnansweredAction).mockResolvedValue({ kind: 'found', id: ID });
    restoreUnanswered();
    await press(/^Save/);
    expect(findUnansweredAction).toHaveBeenCalledExactlyOnceWith('Price talk', expect.any(Number));
    expect(addCourseAction).not.toHaveBeenCalled();
    expect(changeCourseAction).toHaveBeenCalledWith(
      ID,
      expect.objectContaining({
        values: expect.objectContaining({ title: 'Revised title' }) as unknown,
      }),
    );
    expect(router.push).toHaveBeenCalledExactlyOnceWith(`/admin/courses/${ID}?added=1`);
  });

  it('waits for a successful lookup before switching an old save to keyed retries', async () => {
    vi.mocked(findUnansweredAction)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ kind: 'found', id: null });
    vi.mocked(addCourseAction).mockResolvedValueOnce({ kind: 'unreachable' });
    restoreUnanswered();
    await press(/^Save/);
    expect(addCourseAction).not.toHaveBeenCalled();
    await press(/^Save/);
    await press(/^Save/);
    expect(findUnansweredAction).toHaveBeenCalledTimes(2);
    expect(keys()).toHaveLength(2);
    expect(keys()[0]).toMatch(/^[\da-f-]{36}$/);
    expect(keys()[1]).toBe(keys()[0]);
  });

  it('gives each try what the ones before it sent, after a reload too', async () => {
    vi.mocked(addCourseAction)
      .mockResolvedValueOnce({ kind: 'unreachable' })
      .mockResolvedValueOnce({ kind: 'unreachable' });
    await toContent();
    await press(STEP_NAME.preview);
    await press(/^Save/);
    await press(/^Save/);
    cleanup();
    renderInTheme(<NewCourse owner={ADMIN} />);
    await press(/^Save/);

    const earlier = vi.mocked(addCourseAction).mock.calls.map(([, , sent]) => sent as unknown[]);
    expect(earlier.map((sent) => sent.length)).toEqual([0, 1, 2]);
    expect(earlier[2]?.[0]).toMatchObject({ title: 'Price talk' });
  });

  it('sends a lost try again under its key, after a reload too, and looks for no draft', async () => {
    vi.mocked(addCourseAction).mockResolvedValueOnce({ kind: 'unreachable' });
    await toContent();
    await press(STEP_NAME.preview);
    await press(/^Save/);
    cleanup();
    renderInTheme(<NewCourse owner={ADMIN} />);
    await press(/^Save/);

    const [first, again] = keys();
    expect(first).toMatch(/^[\da-f-]{36}$/);
    expect(again).toBe(first);
    expect(findUnansweredAction).not.toHaveBeenCalled();
    expect(changeCourseAction).not.toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledExactlyOnceWith(`/admin/courses/${ID}?added=1`);
  });

  it('can be made again after someone deleted the draft, and says which videos went with it', async () => {
    const items = [anItem(1, 'Why price comes up'), anItem(2, 'Ladders', { content: aFilm() })];
    const modules = [{ id: moduleId(1), title: 'The basics', items }];
    const values = { ...EMPTY_FORM, title: 'Price talk' };
    const edit = withChange(editOf(theModules({ courseId: ID, modules })), {
      do: 'rename_module',
      key: moduleId(1),
      title: 'First steps',
    });
    keepCourse(ADMIN, { step: 'preview', values, edit, courseId: ID });
    vi.mocked(changeCourseAction).mockResolvedValueOnce({ kind: 'gone' });
    renderInTheme(<NewCourse owner={ADMIN} />);
    await press(/^Save/);
    expect(screen.getByRole('alert').textContent).toMatch(/Upload again: “Ladders”\.$/);
    await press(/^Save/);
    expect(addCourseAction).toHaveBeenCalledTimes(1);
    const sent = saved().at(-1) as SaveModulesBody;
    expect(sent.modules).toMatchObject([
      { title: 'First steps', items: [{ title: 'Why price comes up' }] },
    ]);
    expect(router.push).toHaveBeenCalledExactlyOnceWith(`/admin/courses/${ID}?added=1`);
  });

  it('says which videos went with a draft that a try sent again finds deleted', async () => {
    const items = [anItem(2, 'Ladders', { content: aFilm() })];
    const modules = [{ id: moduleId(1), title: 'The basics', items }];
    const values = { ...EMPTY_FORM, title: 'Price talk' };
    const sent = { key: ID, tries: [values] };
    const edit = editOf(theModules({ courseId: ID, modules }));
    keepCourse(ADMIN, { step: 'preview', values, edit, courseId: ID, sent });
    vi.mocked(addCourseAction).mockResolvedValueOnce({ kind: 'gone' });
    renderInTheme(<NewCourse owner={ADMIN} />);
    await press(/^Save/);
    expect(addCourseAction).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert').textContent).toMatch(/Upload again: “Ladders”\.$/);
  });

  it('starts a new try when the course of the lost one was deleted since', async () => {
    vi.mocked(addCourseAction)
      .mockResolvedValueOnce({ kind: 'unreachable' })
      .mockResolvedValueOnce({ kind: 'gone' });
    await toContent();
    await press(STEP_NAME.preview);
    await press(/^Save/);
    await press(/^Save/);
    await press(/^Save/);

    const [first, again, next] = keys();
    expect(again).toBe(first);
    expect(next).not.toBe(first);
    expect(router.push).toHaveBeenCalledTimes(1);
  });

  it('shows what someone else made of a lost try, then changes only what was typed', async () => {
    const theirs = aCourse({ id: ID, title: 'Theirs now', content: null, published: false });
    vi.mocked(addCourseAction).mockResolvedValue({
      kind: 'changed_meanwhile',
      now: seenFormOf(theirs),
    });
    await toContent();
    await press(STEP_NAME.preview);
    await press(/^Save/);

    expect(screen.getByRole('alert').textContent).toMatch(
      /changed since it was added.*Course name is now “Theirs now”/,
    );
    expect(router.push).not.toHaveBeenCalled();
    expect(changeCourseAction).not.toHaveBeenCalled();
    await press(/^Save/);
    expect(changeCourseAction).toHaveBeenCalledWith(
      ID,
      expect.objectContaining({
        values: expect.objectContaining({ title: 'Price talk' }) as unknown,
        opened: expect.objectContaining({
          values: expect.objectContaining({ title: 'Theirs now' }) as unknown,
        }) as unknown,
      }),
    );
    expect(addCourseAction).toHaveBeenCalledTimes(1);
  });

  it('stops calling a restored course a draft when the save reveals its publication', async () => {
    const values = { ...EMPTY_FORM, title: 'Price talk' };
    const sent = { key: crypto.randomUUID(), tries: [values] };
    keepCourse(ADMIN, { step: 'preview', values, edit: NEW_EDIT, courseId: ID, sent });
    const theirs = aCourse({ id: ID, title: 'Their title', content: null, published: true });
    vi.mocked(addCourseAction).mockResolvedValue({
      kind: 'changed_meanwhile',
      now: seenFormOf(theirs),
    });
    renderInTheme(<NewCourse owner={ADMIN} />);
    expect(await screen.findByText(NEW_COPY.halfSaved)).toBeTruthy();
    await press(/^Save/);

    expect(screen.getByRole('alert').textContent).toContain(NEW_COPY.publishedSinceAdded);
    const published = screen.getByText('Published', { exact: true });
    expect(
      within(screen.getByRole('alert')).getByRole('heading', { name: 'Published', level: 2 }),
    ).toBe(published);
    expect(screen.queryByText(NEW_COPY.halfSaved)).toBeNull();
    expect(screen.getByText(NEW_COPY.restored)).toBeTruthy();
    expect(screen.getByRole('link', { name: NEW_COPY.viewCourses }).getAttribute('href')).toBe(
      '/admin/courses',
    );
    expect(button(NEW_COPY.startAgain)).toHaveProperty('disabled', false);
    expect(changeCourseAction).not.toHaveBeenCalled();

    let finish: () => void = () => undefined;
    vi.mocked(changeCourseAction).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = () => resolve({ kind: 'saved', id: ID });
      }),
    );
    await press(NEW_COPY.saveLive);
    const details = screen.getByRole('group', { name: 'Course details' });
    expect(within(details).getByText('Published', { exact: true })).toBe(
      screen.getByText('Published', { exact: true }),
    );
    await act(async () => finish());
    expect(changeCourseAction).toHaveBeenCalledOnce();
  });

  it('stays where it is while it is being saved', async () => {
    vi.mocked(addCourseAction).mockReturnValue(new Promise(() => undefined));
    await toContent();
    await press(STEP_NAME.preview);
    await press(/^Save/);
    await press(NEW_COPY.editDetails);
    expect(title()).toBe('Review and publish');
  });

  it.each([
    ['title', 'Course name', 'Description'],
    ['description', 'Description', 'Course name'],
  ] as const)('returns to Details when the server refuses the %s', async (key, label, other) => {
    const name = 'Price talk';
    const description = 'How to talk about price.';
    vi.mocked(addCourseAction).mockResolvedValue({
      kind: 'invalid',
      errors: { [key]: FIELD_ERRORS[key] },
    });
    renderInTheme(<NewCourse owner={ADMIN} />);
    fill('Course name', name);
    fill('Description', description);
    await press(NEW_COPY.toContent);
    await press(STEP_NAME.preview);
    await press(/^Save/);

    const error = await screen.findByText(FIELD_ERRORS[key]);
    expect(title()).toBe(NEW_COPY.detailsTitle);
    expect(field('Course name')).toHaveProperty('value', name);
    expect(field('Description')).toHaveProperty('value', description);
    expect(field(label).getAttribute('aria-invalid')).toBe('true');
    const describedBy = field(label).getAttribute('aria-describedby')?.split(/\s+/);
    expect(describedBy?.some((id) => document.getElementById(id)?.contains(error))).toBe(true);
    expect(field(other).getAttribute('aria-invalid')).not.toBe('true');
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe('an error on the name', () => {
  const refused = async (): Promise<void> => {
    renderInTheme(<NewCourse owner={ADMIN} />);
    await press(NEW_COPY.toContent);
    expect(screen.getByText(FIELD_ERRORS.titleNeeded)).toBeTruthy();
  };

  it('goes as soon as the name is one', async () => {
    await refused();
    fill('Course name', 'P');
    expect(screen.queryByText(FIELD_ERRORS.titleNeeded)).toBeNull();
    expect(field('Course name').getAttribute('aria-invalid')).not.toBe('true');
  });

  it('stays while what is typed is still not a name', async () => {
    await refused();
    fill('Course name', '   ');
    expect(screen.getByText(FIELD_ERRORS.titleNeeded)).toBeTruthy();
    expect(field('Course name').getAttribute('aria-invalid')).toBe('true');
  });

  it('stays while another field is typed in', async () => {
    await refused();
    fill('Description', 'How to talk about price.');
    expect(screen.getByText(FIELD_ERRORS.titleNeeded)).toBeTruthy();
  });

  it('from the server goes once the name is changed', async () => {
    vi.mocked(addCourseAction).mockResolvedValue({
      kind: 'invalid',
      errors: { title: FIELD_ERRORS.title },
    });
    await toContent();
    await press(STEP_NAME.preview);
    await press(/^Save/);
    expect(screen.getByText(FIELD_ERRORS.title)).toBeTruthy();
    fill('Course name', 'Price talk two');
    expect(screen.queryByText(FIELD_ERRORS.title)).toBeNull();
  });
});

describe('a new course that was left unfinished', () => {
  const notice = () => screen.queryByText(NEW_COPY.restored);
  /** A menu link, the browser's Back or a reload: the page goes, and is opened again. */
  const leaveAndReturn = (as = ADMIN): void => {
    cleanup();
    go.replace.call(window.history, null, '', '/admin/courses/new');
    renderInTheme(<NewCourse owner={as} />);
  };

  it('says nothing about it on a first visit', () => {
    renderInTheme(<NewCourse owner={ADMIN} />);
    expect(notice()).toBeNull();
  });

  it('is back as it was typed, and says so politely', async () => {
    renderInTheme(<NewCourse owner={ADMIN} />);
    fill('Course name', 'Price talk');
    fill('Description', 'How to talk about price.');
    leaveAndReturn();
    expect((field('Course name') as HTMLInputElement).value).toBe('Price talk');
    expect((field('Description') as HTMLTextAreaElement).value).toBe('How to talk about price.');
    expect(screen.getByText(NEW_COPY.restored).closest('[role="status"]')).not.toBeNull();
  });

  it('is not shown to the next person who signs in in the same tab, nor kept for the first', async () => {
    await toContent();
    leaveAndReturn('the next person');
    expect(title()).toBe(NEW_COPY.detailsTitle);
    expect((field('Course name') as HTMLInputElement).value).toBe('');
    expect(notice()).toBeNull();
    leaveAndReturn();
    expect(notice()).toBeNull();
    expect((field('Course name') as HTMLInputElement).value).toBe('');
  });

  it('is back on the step it was left on, with its item', async () => {
    await toContent();
    await addPage();
    leaveAndReturn();
    expect(title()).toBe('Price talk');
    expect(screen.getByText('learn.example.org/price-talk')).toBeTruthy();
    expect(notice()).not.toBeNull();
    await press(NEW_COPY.toPreview);
    expect(notice()).toBeNull();
  });

  it('asks what comes first again when nothing was in it yet', async () => {
    await toContent();
    leaveAndReturn();
    expect(title()).toBe(FIRST_COPY.title);
    expect(notice()).not.toBeNull();
  });

  it('never opens a later step while the name is not filled in', async () => {
    await toContent();
    await press(NEW_COPY.back);
    fill('Course name', '');
    fill('Description', 'How to talk about price.');
    cleanup();
    go.replace.call(window.history, null, '', '/admin/courses/new?step=preview');
    renderInTheme(<NewCourse owner={ADMIN} />);
    expect(title()).toBe(NEW_COPY.detailsTitle);
    expect(window.location.search).toBe('');
  });

  it('starts again from an empty form, with focus on the heading', async () => {
    await toContent();
    leaveAndReturn();
    await press(NEW_COPY.startAgain);
    expect(title()).toBe(NEW_COPY.detailsTitle);
    expect((field('Course name') as HTMLInputElement).value).toBe('');
    expect(notice()).toBeNull();
    expect(document.activeElement?.textContent).toBe(NEW_COPY.detailsTitle);
    leaveAndReturn();
    expect(notice()).toBeNull();
  });

  it('is not kept once the course is saved', async () => {
    await toContent();
    await press(STEP_NAME.preview);
    await press(/^Save/);
    expect(router.push).toHaveBeenCalledWith(`/admin/courses/${ID}?added=1`);
    leaveAndReturn();
    expect(notice()).toBeNull();
    expect((field('Course name') as HTMLInputElement).value).toBe('');
  });

  it('is not kept once the course is published', async () => {
    await toContent();
    await addPage();
    await press(NEW_COPY.toPreview);
    await press(/^Publish/);
    expect(router.push).toHaveBeenCalledWith(`/admin/courses/${ID}/published`);
    leaveAndReturn();
    expect(notice()).toBeNull();
  });

  it.each(['pending', 'unreachable', 'failed'] as const)(
    'warns after a reload when the save is %s',
    async (kind) => {
      if (kind === 'pending') {
        vi.mocked(addCourseAction).mockReturnValueOnce(new Promise<SaveResult>(() => undefined));
      } else {
        vi.mocked(addCourseAction).mockResolvedValueOnce(
          kind === 'failed' ? { kind, requestId: null } : { kind },
        );
      }
      await toContent();
      await press(STEP_NAME.preview);
      await press(/^Save/);
      leaveAndReturn();
      expect(title()).toBe('Review and publish');
      expect(screen.getByText(/may already be in your list/)).toBeTruthy();
      expect(screen.getByRole('link', { name: 'View courses' }).getAttribute('href')).toBe(
        '/admin/courses',
      );
      await press(NEW_COPY.startAgain);
      expect(screen.queryByText(/may already be in your list/)).toBeNull();
    },
  );

  it.each(['conflict', 'forbidden', 'signed_out', 'invalid'] as const)(
    'keeps an ordinary draft after %s',
    async (kind) => {
      vi.mocked(addCourseAction).mockResolvedValueOnce(
        kind === 'invalid' ? { kind, errors: {} } : { kind },
      );
      await toContent();
      await press(STEP_NAME.preview);
      await press(/^Save/);
      leaveAndReturn();
      expect(notice()).not.toBeNull();
    },
  );

  it('keeps the original details across a reload after a lost creation response', async () => {
    const now = seenFormOf(
      aCourse({ id: ID, title: 'Price talk', published: false, content: null }),
    );
    vi.mocked(addCourseAction)
      .mockResolvedValueOnce({ kind: 'unreachable' })
      .mockResolvedValueOnce({ kind: 'changed_meanwhile', now });
    await toContent();
    await press(STEP_NAME.preview);
    await press(/^Save/);
    await press(NEW_COPY.editDetails);
    fill('Course name', 'Revised');
    leaveAndReturn();
    await press(NEW_COPY.toContent);
    await press(STEP_NAME.preview);
    await press(/^Save/);
    expect(addCourseAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: 'Revised' }),
      expect.any(String),
      [expect.objectContaining({ title: 'Price talk' })],
    );
    expect(changeCourseAction).not.toHaveBeenCalled();
    await press(/^Save/);
    expect(vi.mocked(changeCourseAction).mock.calls[0]?.[1]).toMatchObject({
      values: { title: 'Revised', coverPhoto: '' },
      opened: { values: { title: 'Price talk' } },
      shownCategory: '',
    });
    expect(addCourseAction).toHaveBeenCalledTimes(2);
  });

  it('starts a fresh draft after a restored course was published elsewhere', async () => {
    await toContent();
    await addPage();
    await press(NEW_COPY.toPreview);
    leaveAndReturn();
    vi.mocked(saveModulesAction).mockResolvedValueOnce({ kind: 'published_meanwhile' });
    await press(/^Save/);
    expect(screen.getByText('Published')).toBeTruthy();
    await press(NEW_COPY.startAgain);
    fill('Course name', 'Another course');
    await press(NEW_COPY.toContent);
    await press(STEP_NAME.preview);
    expect(screen.getByText('Draft')).toBeTruthy();
    expect(screen.queryByText('Published')).toBeNull();
  });

  it('cannot be started again while it is being saved', async () => {
    let answer: (result: SaveResult) => void = () => undefined;
    vi.mocked(addCourseAction).mockReturnValueOnce(
      new Promise<SaveResult>((done) => {
        answer = done;
      }),
    );
    await toContent();
    await press(STEP_NAME.preview);
    leaveAndReturn();
    const again = () => button(NEW_COPY.startAgain) as HTMLButtonElement;
    expect(again().disabled).toBe(false);
    await press(/^Save/);
    expect(again().disabled).toBe(true);
    answer({ kind: 'unreachable' });
    await waitFor(() => expect(again().disabled).toBe(false));
    expect(title()).toBe('Review and publish');
  });

  it('is not kept after leaving with Cancel', async () => {
    renderInTheme(<NewCourse owner={ADMIN} />);
    fill('Course name', 'Price talk');
    await press(NEW_COPY.cancel);
    await press(NEW_COPY.leave);
    leaveAndReturn();
    expect(notice()).toBeNull();
    expect((field('Course name') as HTMLInputElement).value).toBe('');
  });
});

describe("the browser's own question before a reload or a closed tab", () => {
  const asked = (): boolean => {
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    return leaving.defaultPrevented;
  };

  it('is asked while something is typed, and not before', () => {
    renderInTheme(<NewCourse owner={ADMIN} />);
    expect(asked()).toBe(false);
    fill('Course name', 'Price talk');
    expect(asked()).toBe(true);
  });

  it('is asked for a course that was put back, and not after starting again', async () => {
    renderInTheme(<NewCourse owner={ADMIN} />);
    fill('Course name', 'Price talk');
    cleanup();
    renderInTheme(<NewCourse owner={ADMIN} />);
    expect(asked()).toBe(true);
    await press(NEW_COPY.startAgain);
    expect(asked()).toBe(false);
  });
});

describe('the empty boxes of the first step', () => {
  it('each show an example, which is not sent', () => {
    renderInTheme(<NewCourse owner={ADMIN} />);
    const exampleIn = (label: string) => field(label).getAttribute('placeholder');
    expect(exampleIn('Course name')).toBe('Handling price objections');
    expect(exampleIn('Description')).toBe('What this course is about, in a sentence or two');
    expect(exampleIn('What will people learn')).toBe(
      'Answer a price objection calmly\nAgree on the next step',
    );
    expect(screen.getByText('Optional. One per line, up to 8.')).toBeTruthy();
    expect(field('Description')).toHaveProperty('value', '');
  });
});

describe('what people will learn', () => {
  const FIELD = 'What will people learn';

  it('is reviewed in the last step and sent with the course', async () => {
    await toContent();
    await press(NEW_COPY.back);
    fill(FIELD, 'Ask first\n\n Listen ');
    await press(NEW_COPY.toContent);
    await press(STEP_NAME.preview);
    const learned = within(screen.getByRole('group', { name: 'What they learn' }));
    expect(learned.getAllByRole('listitem').map((line) => line.textContent)).toEqual([
      'Ask first',
      'Listen',
    ]);
    await press(NEW_COPY.draft.full);
    expect(addCourseAction).toHaveBeenCalledWith(
      expect.objectContaining({ objectives: 'Ask first\n\n Listen ' }),
      expect.any(String),
      [],
    );
  });

  it('holds the first step while there are too many', async () => {
    renderInTheme(<NewCourse owner={ADMIN} />);
    fill('Course name', 'Price talk');
    fill(FIELD, 'One\n'.repeat(9));
    await press(NEW_COPY.toContent);
    expect(screen.getByText(FIELD_ERRORS.objectives)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(field(FIELD)));
    expect(title()).toBe(NEW_COPY.detailsTitle);
  });
});

describe('the cover picture of a new course', () => {
  const PICTURE = { contentType: 'image/png', data: 'AAAA' } as const;
  const change = () =>
    fireEvent.click(screen.getByRole('button', { name: COVER_COPY.changeLabel }));
  const start = () => {
    const shown = renderInTheme(<NewCourse owner={ADMIN} />);
    fill('Course name', 'Price talk');
    change();
    return shown;
  };
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });
  const upload = async (container: HTMLElement) => {
    vi.mocked(shrink).mockResolvedValue(PICTURE);
    const input = container.querySelector<HTMLInputElement>('input[type=file]');
    await userEvent.upload(
      input as HTMLInputElement,
      new File(['x'], 'me.png', { type: 'image/png' }),
    );
  };
  const saveDraft = async () => {
    await press(NEW_COPY.toContent);
    await press(STEP_NAME.preview);
    await press(NEW_COPY.draft.full);
  };
  const reviewed = (container: HTMLElement) =>
    container.querySelector('[aria-label="Course details"] img')?.getAttribute('src');

  it('shows the uploaded cover and sends its version only on the confirmed stock photo save', async () => {
    const coverVersion = crypto.randomUUID();
    const theirs = aCourse({ id: ID, title: 'Price talk', coverPhoto: null, coverVersion });
    vi.mocked(addCourseAction).mockResolvedValue({
      kind: 'changed_meanwhile',
      now: seenFormOf(theirs),
    });
    start();
    const [, second] = choicesOf('', '');
    await userEvent.click(screen.getByRole('radio', { name: second?.shows }));
    await saveDraft();

    expect(screen.getByRole('alert').textContent).toContain(
      'Cover picture is now an uploaded picture',
    );
    expect(changeCourseAction).not.toHaveBeenCalled();
    await press(/^Save/);
    expect(changeCourseAction).toHaveBeenCalledWith(
      ID,
      expect.objectContaining({ opened: expect.objectContaining({ coverVersion }) }),
    );
  });

  it('goes with the course as the photo that was chosen, and shows in the review', async () => {
    const { container } = start();
    const [, second] = choicesOf('', '');
    await userEvent.click(screen.getByRole('radio', { name: second?.shows }));
    await press(NEW_COPY.toContent);
    await press(STEP_NAME.preview);
    expect(reviewed(container)).toBe(second?.src);
    await press(NEW_COPY.draft.full);
    expect(addCourseAction).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Price talk', coverPhoto: second?.name }),
      expect.any(String),
      [],
    );
    expect(sendPictureAction).not.toHaveBeenCalled();
  });

  it('is sent once the course is there, when it is the person’s own', async () => {
    vi.mocked(sendPictureAction).mockResolvedValue({ kind: 'saved', id: ID });
    const { container } = start();
    await upload(container);
    await saveDraft();
    expect(sendPictureAction).toHaveBeenCalledExactlyOnceWith(
      ID,
      { ...PICTURE, coverVersion: null },
      false,
    );
    expect(router.push).toHaveBeenCalledWith(`/admin/courses/${ID}?added=1`);
  });

  it('can be tried again on the same course when only the picture failed', async () => {
    vi.mocked(sendPictureAction).mockResolvedValueOnce({ kind: 'unreachable' });
    const { container } = start();
    await upload(container);
    await saveDraft();
    expect(await screen.findByText(/saved as a draft, but not its picture/)).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();

    vi.mocked(sendPictureAction).mockResolvedValueOnce({ kind: 'saved', id: ID });
    await press(NEW_COPY.draft.full);
    expect(addCourseAction).toHaveBeenCalledTimes(2);
    const [first, key] = vi.mocked(addCourseAction).mock.calls[0] ?? [];
    const [retried, sameKey, earlier] = vi.mocked(addCourseAction).mock.calls[1] ?? [];
    expect(first).toMatchObject({ coverPhoto: expect.any(String) });
    expect(retried).toEqual(first);
    expect(sameKey).toBe(key);
    expect(earlier).toEqual([first]);
    expect(changeCourseAction).not.toHaveBeenCalled();
    expect(sendPictureAction).toHaveBeenCalledTimes(2);
    expect(router.push).toHaveBeenCalledWith(`/admin/courses/${ID}?added=1`);
  });

  it('waits for one more press when someone published the draft since its picture failed', async () => {
    const live = aCourse({
      id: ID,
      title: 'Price talk',
      description: null,
      published: true,
      content: null,
    });
    vi.mocked(createCourse).mockResolvedValue({ ok: true, data: live });
    vi.mocked(addCourseAction)
      .mockResolvedValueOnce({ kind: 'saved', id: ID })
      .mockResolvedValueOnce({ kind: 'saved', id: ID })
      .mockImplementation(addCourse);
    vi.mocked(sendPictureAction)
      .mockResolvedValueOnce({ kind: 'unreachable' })
      .mockResolvedValueOnce({ kind: 'published_meanwhile' })
      .mockResolvedValueOnce({ kind: 'saved', id: ID });
    const { container } = start();
    await upload(container);
    await press(NEW_COPY.toContent);
    await addPage();
    await press(NEW_COPY.toPreview);
    await press(NEW_COPY.draft.full);
    expect(await screen.findByText(/saved as a draft, but not its picture/)).toBeTruthy();

    await press(NEW_COPY.draft.full);
    const { textContent } = screen.getByRole('alert');
    expect(textContent).toMatch(/published this course in the meantime/);
    expect(textContent).toContain('The details and lessons were saved, but the picture was not.');
    expect(textContent).not.toMatch(/what you changed is not saved yet/);
    expect(router.push).not.toHaveBeenCalled();

    await press(NEW_COPY.saveLive);
    const sent = vi.mocked(sendPictureAction).mock.calls.map(([, , wasPublished]) => wasPublished);
    expect(sent).toEqual([false, false, true]);
    expect(saveModulesAction).toHaveBeenCalledOnce();
    expect(addCourseAction).toHaveBeenCalledTimes(3);
    expect(createCourse).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ key: vi.mocked(addCourseAction).mock.calls[0]?.[1] }),
    );
    expect(router.push).toHaveBeenCalledWith(`/admin/courses/${ID}?added=1`);
  });

  it('does not carry live confirmation to a new draft if the recovered course was deleted', async () => {
    const replacement = crypto.randomUUID();
    vi.mocked(addCourseAction)
      .mockResolvedValueOnce({ kind: 'saved', id: ID })
      .mockResolvedValueOnce({ kind: 'gone' })
      .mockResolvedValueOnce({ kind: 'saved', id: replacement });
    vi.mocked(sendPictureAction)
      .mockResolvedValueOnce({ kind: 'published_meanwhile' })
      .mockResolvedValueOnce({ kind: 'saved', id: replacement });
    const { container } = start();
    await upload(container);
    await saveDraft();
    await press(NEW_COPY.saveLive);
    await press(NEW_COPY.draft.full);

    const [first, retry, next] = vi.mocked(addCourseAction).mock.calls;
    expect(retry?.[1]).toBe(first?.[1]);
    expect(retry?.[4]).toBe(true);
    expect(next?.[1]).not.toBe(first?.[1]);
    expect(next?.[4]).toBe(false);
    expect(sendPictureAction).toHaveBeenLastCalledWith(
      replacement,
      { ...PICTURE, coverVersion: null },
      false,
    );
  });

  it('asks to review a different stored cover before replacing it with the chosen upload', async () => {
    const coverVersion = crypto.randomUUID();
    const theirs = aCourse({
      id: ID,
      title: 'Price talk',
      published: false,
      coverPhoto: null,
      coverVersion,
    });
    vi.mocked(sendPictureAction)
      .mockResolvedValueOnce({ kind: 'changed_meanwhile', now: seenFormOf(theirs) })
      .mockResolvedValueOnce({ kind: 'saved', id: ID });
    const { container } = start();
    await upload(container);
    await saveDraft();

    expect(screen.getByRole('alert').textContent).toContain(
      'Cover picture is now an uploaded picture',
    );
    expect(sendPictureAction).toHaveBeenCalledExactlyOnceWith(
      ID,
      { ...PICTURE, coverVersion: null },
      false,
    );
    expect(router.push).not.toHaveBeenCalled();

    await press(NEW_COPY.draft.full);
    expect(sendPictureAction).toHaveBeenLastCalledWith(ID, { ...PICTURE, coverVersion }, false);
    expect(router.push).toHaveBeenCalledWith(`/admin/courses/${ID}?added=1`);
  });

  it('keeps the saved lesson order when another cover conflict adopts the saved description', async () => {
    const base = seenFormOf(
      aCourse({ id: ID, title: 'Price talk', description: '', published: false, content: null }),
    );
    const first = {
      ...base,
      initial: { ...base.initial, inOrder: false, url: 'https://learn.example.org/previous' },
    };
    const coverVersion = crypto.randomUUID();
    const latest = {
      ...base,
      course: { ...base.course, coverVersion },
      initial: { ...base.initial, description: 'Colleague notes', inOrder: true },
    };
    vi.mocked(sendPictureAction)
      .mockResolvedValueOnce({ kind: 'changed_meanwhile', now: first })
      .mockResolvedValueOnce({ kind: 'changed_meanwhile', now: latest })
      .mockResolvedValueOnce({ kind: 'saved', id: ID });
    const { container } = start();
    await upload(container);
    await saveDraft();
    await press(NEW_COPY.draft.full);
    expect(screen.getByRole('alert').textContent).toContain(
      'Cover picture is now an uploaded picture',
    );
    await press(NEW_COPY.draft.full);
    expect(changeCourseAction).toHaveBeenLastCalledWith(
      ID,
      expect.objectContaining({
        values: expect.objectContaining({ description: 'Colleague notes', inOrder: true }),
        opened: expect.objectContaining({ values: latest.initial }),
      }),
    );
  });

  const chooseLarge = (container: HTMLElement) => {
    let answer: (picture: typeof PICTURE | null) => void = () => undefined;
    vi.mocked(shrink).mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    fireEvent.change(container.querySelector('input[type=file]') as HTMLInputElement, {
      target: { files: [new File(['x'], 'large.png', { type: 'image/png' })] },
    });
    return (picture: typeof PICTURE | null) => act(async () => answer(picture));
  };
  const isBusy = () =>
    screen.getByRole('button', { name: NEW_COPY.draft.full }).getAttribute('aria-busy') === 'true';

  it('is waited for at the last step while it is made smaller', async () => {
    vi.mocked(sendPictureAction).mockResolvedValue({ kind: 'saved', id: ID });
    const { container } = start();
    const finish = chooseLarge(container);
    await saveDraft();
    expect(isBusy()).toBe(true);
    expect(addCourseAction).not.toHaveBeenCalled();

    await finish(PICTURE);
    expect(isBusy()).toBe(false);
    await press(NEW_COPY.draft.full);
    expect(sendPictureAction).toHaveBeenCalledExactlyOnceWith(
      ID,
      { ...PICTURE, coverVersion: null },
      false,
    );
  });

  it('is said to be unreadable at the last step too', async () => {
    const { container } = start();
    const finish = chooseLarge(container);
    await saveDraft();
    await finish(null);
    expect(screen.getByText(COVER_COPY.unreadable)).toBeTruthy();
    expect(isBusy()).toBe(false);
  });

  it('is kept by the tab as a photo, and an upload is said to be lost', async () => {
    const [, second] = choicesOf('', '');
    start();
    await userEvent.click(screen.getByRole('radio', { name: second?.shows }));
    cleanup();
    const { container } = renderInTheme(<NewCourse owner={ADMIN} />);
    change();
    const again = screen.getByRole<HTMLInputElement>('radio', { name: second?.shows });
    expect(again.checked).toBe(true);
    expect(screen.queryByText(new RegExp(NEW_COPY.pictureLost))).toBeNull();

    await upload(container);
    cleanup();
    renderInTheme(<NewCourse owner={ADMIN} />);
    expect(screen.getByText(new RegExp(NEW_COPY.pictureLost))).toBeTruthy();
    expect(screen.queryByRole('img', { name: COVER_COPY.now(COVER_COPY.own) })).toBeNull();
  });
});
