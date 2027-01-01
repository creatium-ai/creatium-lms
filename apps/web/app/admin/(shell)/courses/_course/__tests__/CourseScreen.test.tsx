import { banner, chooseCourseAction, more, openMore } from './course-menu';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  aCoach,
  aCourse,
  aLearner,
  anOtherCourse,
  anUploadedVideo,
  aPackageCourse,
  aRoleplay,
  aToolCourse,
  aVideo,
  COURSE_ID,
} from '../../../../../../test/courses';
import { anItem, aPage, moduleId, theModules } from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import { answered } from '../../../../../../test/survey';
import { publishCourseAction, removeLearnerAction } from '../../_actions/actions';
import { PUBLISH_COPY } from '../../_copy/courses';
import { toRow } from '../../_learners/model';
import { readSignedUp } from '../../_sessions/actions';
import { keptText } from '../../_sessions/copy';
import { abilitiesOf } from '../abilities';
import { CourseScreen, type CourseScreenProps } from '../CourseScreen';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/' }));
vi.mock('../../_actions/actions', () => ({
  publishCourseAction: vi.fn(),
  removeLearnerAction: vi.fn(),
  enrolRoundAction: vi.fn(),
  searchPeopleAction: vi.fn(() => Promise.resolve({ kind: 'people', people: [], next: null })),
}));
vi.mock('../../_sessions/actions', () => ({ readSignedUp: vi.fn() }));

const ADMIN = abilitiesOf(['courses.manage', 'enrolments.manage', 'people.read', 'progress.read']);
const AUTHOR = abilitiesOf(['courses.manage']);
const rows = [toRow(aLearner())];
const SHOWN: CourseScreenProps = {
  view: { kind: 'course', course: aCourse() },
  assigned: { kind: 'assigned', rows: [], more: false },
  learners: { kind: 'learners', status: 'all', rows, after: null, next: null },
  abilities: ADMIN,
  mark: null,
};
/** The first page of a list that goes on. */
const MORE = { kind: 'learners', status: 'all', rows, after: null, next: 'later' } as const;
const show = (changes: Partial<CourseScreenProps> = {}) =>
  renderInTheme(<CourseScreen {...SHOWN} {...changes} />);
const showWith = (...objectives: string[]) =>
  show({ view: { kind: 'course', course: aCourse({ objectives }) } });
const TO_PUBLISH = PUBLISH_COPY.toPublish;
const button = (name: string | RegExp) => screen.queryByRole('button', { name });
const tab = (name: RegExp) => screen.getByRole('tab', { name });
const openTab = (name: RegExp) => fireEvent.click(tab(name));
const reveal = vi.fn();
const unpublish = () => {
  chooseCourseAction('Unpublish');
  const question = within(screen.getByRole('alertdialog'));
  fireEvent.click(question.getByRole('button', { name: 'Unpublish' }));
};
const openPanel = () => screen.getByRole('tabpanel').getAttribute('aria-labelledby');

beforeEach(() => {
  vi.mocked(publishCourseAction).mockReset();
  vi.mocked(removeLearnerAction).mockReset();
  vi.mocked(readSignedUp).mockReset();
  router.push.mockReset();
  router.refresh.mockReset();
  Element.prototype.scrollIntoView = reveal.mockReset();
});
afterEach(cleanup);

describe('one course', () => {
  it('only shows the optional certificate control in Details', () => {
    show({ certificates: <button type="button">Issue certificates</button> });
    expect(button('Issue certificates')).toBeNull();
    openTab(/^Details/);
    expect(button('Issue certificates')).toBeTruthy();
  });

  it('hides certificate settings from an audit reader without course management access', () => {
    show({
      abilities: abilitiesOf(['audit.read']),
      certificates: <button type="button">Issue certificates</button>,
    });
    openTab(/^Details/);
    expect(button('Issue certificates')).toBeNull();
  });

  it('confirms a live save when the new course is already published', () => {
    show({ mark: 'added', view: { kind: 'course', course: aCourse({ published: true }) } });
    expect(screen.getByText('Changes saved. Learners can see them now.')).toBeTruthy();
    expect(screen.queryByText(/saved as a draft/)).toBeNull();
  });

  it.each([/^Course/, /^People/, /^Details/])('offers the same course menu on %s', (tabName) => {
    show({ abilities: abilitiesOf(['courses.manage', 'audit.read']) });
    openTab(tabName);
    expect(more().getAttribute('aria-label')).toBe('More: Handling price objections');
    expect(banner().getByRole('button', { name: /^More: / })).toBe(more());
    expect(screen.queryByRole('link', { name: 'Audit log' })).toBeNull();
    const menu = openMore();
    expect(menu.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Copy course',
      'Start again with new people',
      'Download course',
      'Unpublish',
      'Audit log',
      'Delete course',
    ]);
    const last = menu.getByRole('menuitem', { name: 'Delete course' });
    expect(last.previousElementSibling).toBe(menu.getByRole('separator'));
    expect(last.getAttribute('data-danger')).toBe('true');
    fireEvent.click(menu.getByRole('menuitem', { name: 'Audit log' }));
    expect(router.push).toHaveBeenCalledWith(`/admin/settings/audit-log?course=${COURSE_ID}`);
  });

  it.each([true, false])('lets its author see it as a learner (published: %s)', (published) => {
    const look = () => banner().queryByRole('link', { name: 'See it as a learner' });
    const course = aCourse({ published });
    show({ view: { kind: 'course', course }, abilities: AUTHOR });
    expect(look()?.getAttribute('href')).toBe(`/courses/${COURSE_ID}/preview`);
    cleanup();
    show({ view: { kind: 'course', course }, abilities: abilitiesOf(['progress.read']) });
    expect(look()).toBeNull();
    cleanup();
    const empty = aCourse({ published: false, content: null });
    show({ view: { kind: 'course', course: empty }, abilities: AUTHOR });
    expect(look()).toBeNull();
  });

  it('offers copy, download and delete for a draft without a tool or audit access', () => {
    show({ view: { kind: 'course', course: aCourse({ published: false }) }, abilities: AUTHOR });
    expect(
      openMore()
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Copy course', 'Download course', 'Delete course']);
  });

  it('omits More without rights, including when tools have been loaded', () => {
    show({ abilities: abilitiesOf([]), tools: { kind: 'list', tools: [] } });
    openTab(/^Details/);
    expect(button(/^More: /)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Edit details' })).toBeNull();
  });

  it('keeps feedback and course editing together on Details for an author', () => {
    show({ abilities: AUTHOR, feedback: { kind: 'survey', survey: answered() } });
    openTab(/^Details/);
    const link = (name: string) => screen.getByRole('link', { name }).getAttribute('href');
    const course = `/admin/courses/${COURSE_ID}`;
    expect(link('Edit details')).toBe(`${course}/edit`);
    expect(link('Change feedback')).toBe(`${course}/feedback`);
    expect(link('12 answers')).toBe(`${course}/feedback#answers`);
  });

  it('offers only the audit log with audit access alone', () => {
    show({ abilities: abilitiesOf(['audit.read']) });
    const menu = openMore();
    expect(menu.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Audit log']);
    expect(menu.queryByRole('separator')).toBeNull();
  });

  it('says what it is, where it stands and who is enrolled', () => {
    show();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Handling price objections');
    expect(screen.getByRole('region', { name: 'Curriculum' })).toBeTruthy();
    openTab(/^Details/);
    const details = within(screen.getByRole('group', { name: 'Course details' }));
    expect(details.getByText('Published')).toBeTruthy();
    openTab(/^People/);
    const table = within(screen.getByRole('table', { name: 'Learners of this course' }));
    expect(table.getByText('Grace Mbeki')).toBeTruthy();
    expect(table.getByText('34%')).toBeTruthy();
  });

  it('shows an author the course but not who is enrolled', () => {
    show({ assigned: null, learners: null, abilities: AUTHOR });
    expect(button('Enroll people')).toBeNull();
    openTab(/^People/);
    expect(button('Enroll people')).toBeNull();
    openTab(/^Details/);
    const menu = openMore();
    expect(menu.getByRole('menuitem', { name: 'Unpublish' })).toBeTruthy();
    expect(menu.queryByRole('menuitem', { name: 'Audit log' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Audit log' })).toBeNull();
    expect(screen.queryByText('Assigned to')).toBeNull();
    expect(screen.getByText(/Admins enroll people/)).toBeTruthy();
  });

  it('is said to be missing when it was deleted between the two reads', () => {
    show({ learners: { kind: 'missing' } });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'This course does not exist',
    );
  });

  it('keeps the course and its learners when only the groups and teams cannot be read', () => {
    show({ assigned: { kind: 'problem', problem: { kind: 'error', requestId: 'req-8' } } });
    expect(screen.getByText(/Reference req-8/)).toBeTruthy();
    openTab(/^People/);
    expect(screen.getByRole('table', { name: 'Learners of this course' })).toBeTruthy();
  });

  it('keeps the course on screen when only its learners cannot be read', () => {
    show({ learners: { kind: 'problem', problem: { kind: 'error', requestId: 'req-7' } } });
    expect(screen.getByRole('region', { name: 'Curriculum' })).toBeTruthy();
    expect(screen.getByText(/Reference req-7/)).toBeTruthy();
  });

  it('opens the enrol dialog when that is why the page was opened', () => {
    show({ mark: 'enrol' });
    expect(screen.getByRole('dialog', { name: /Enroll people in/ })).toBeTruthy();
  });
});

describe('the parts of the page', () => {
  it('are three tabs, of which the course itself is open first', () => {
    show();
    expect(screen.getAllByRole('tab').map((one) => one.textContent)).toEqual([
      'Course',
      'People 1',
      'Details',
    ]);
    expect(openPanel()).toBe(tab(/^Course/).id);
    openTab(/^Details/);
    expect(openPanel()).toBe(tab(/^Details/).id);
    expect(tab(/^Details/).getAttribute('aria-controls')).toBe(screen.getByRole('tabpanel').id);
  });

  it('say how many people have the course only where that is known', () => {
    show({ learners: MORE, counts: { learners: 24, completed: 3 } });
    expect(tab(/^People/).textContent).toBe('People 24');
    cleanup();
    show({ learners: MORE, counts: null });
    expect(tab(/^People/).textContent).toBe('People');
    cleanup();
    show({ learners: { ...MORE, rows: [], next: null }, counts: { learners: 0, completed: 0 } });
    expect(tab(/^People/).textContent).toBe('People');
  });

  it('say as many people as the list shows, with those who left', () => {
    const left = toRow(aLearner({ removedAt: '2026-12-01T10:00:00.000Z' }));
    const all = { ...MORE, rows: [...rows, left], next: null };
    show({ learners: all, counts: { learners: 1, completed: 0 } });
    expect(tab(/^People/).textContent).toBe('People 2');
  });

  it('say how many people the course has while a filter shows a few of them', () => {
    const late = { ...MORE, status: 'late', next: null } as const;
    show({ learners: late, counts: { learners: 24, completed: 3 } });
    expect(tab(/^People/).textContent).toBe('People 24');
  });

  it.each([
    ['to enroll people', { mark: 'enrol' }],
    ['at a later page or a filter of the learners', { atLearners: true }],
  ] as const)('open at the people when the page was opened %s', (_why, changes) => {
    show(changes);
    // The dialog hides the page behind it from a screen reader.
    const people = screen.getByRole('tab', { name: /^People/, hidden: true });
    expect(people.getAttribute('aria-selected')).toBe('true');
  });

  it('offer enrolling once: at the top when it is published, with the people when it is not', () => {
    show();
    openTab(/^People/);
    expect(screen.getAllByRole('button', { name: 'Enroll people' })).toHaveLength(1);
    cleanup();
    show({ view: { kind: 'course', course: aCourse({ published: false }) } });
    expect(button('Enroll people')).toBeNull();
    openTab(/^People/);
    expect(button('Enroll people')).toBeTruthy();
  });

  it('say what people can do after the course, when it says so', () => {
    show();
    expect(screen.queryByText(/After this course/)).toBeNull();
    cleanup();
    showWith('Answer a price objection', 'Close with a next step');
    const outcomes = within(screen.getByRole('region', { name: 'After this course, people can' }));
    expect(outcomes.getAllByRole('listitem').map((one) => one.textContent)).toEqual([
      'Answer a price objection',
      'Close with a next step',
    ]);
    expect(outcomes.queryByRole('button')).toBeNull();
  });

  it('shows three outcomes at first, then all of them, and three again', () => {
    showWith('One', 'Two', 'Three', 'Four');
    const left = () => document.querySelectorAll('li[data-more]').length;
    const press = (name: string) => fireEvent.click(screen.getByText(name));
    expect(left()).toBe(1);
    press('Show all');
    expect(left()).toBe(0);
    press('Show fewer');
    expect(left()).toBe(1);
  });
});

describe('changing a course from its page', () => {
  it.each([
    ['link', aCourse()],
    ['coach', aCoach()],
    ['roleplay', aRoleplay()],
    ['outside tool', aToolCourse()],
    ['package', aPackageCourse('scorm')],
    ['type it does not know', anOtherCourse()],
  ])('is offered for a %s', (_kind, course) => {
    show({ view: { kind: 'course', course } });
    openTab(/^Details/);
    const change = screen.getByRole('link', { name: 'Edit details' });
    expect(change.textContent).toBe('Edit');
    expect(change.previousElementSibling?.textContent).toBe('Course details');
    expect(
      within(screen.getByRole('group', { name: 'Course details' })).queryByRole('button'),
    ).toBeNull();
    expect(change.getAttribute('href')).toBe(`/admin/courses/${COURSE_ID}/edit`);
  });
});

describe('uploading from a course', () => {
  const uploads = () =>
    screen
      .queryAllByRole('link', { name: /^(Upload |Replace |Captions$)/ })
      .map((link) => [link.textContent, link.getAttribute('href')]);

  it.each([
    [
      'an empty course',
      aCourse({ content: null, published: false }),
      [
        ['Upload a video', `/admin/courses/${COURSE_ID}/video`],
        ['Upload a package', `/admin/courses/${COURSE_ID}/package`],
      ],
    ],
    ['a link', aCourse(), []],
    [
      'a video from its address',
      aVideo(),
      [['Replace the video', `/admin/courses/${COURSE_ID}/video`]],
    ],
    [
      'an uploaded video',
      anUploadedVideo(),
      [
        ['Captions', `/admin/courses/${COURSE_ID}/captions`],
        ['Replace the video', `/admin/courses/${COURSE_ID}/video`],
      ],
    ],
    ['a coach', aCoach(), []],
    ['a type it does not know', anOtherCourse(), []],
    [
      'a package',
      aPackageCourse('cmi5'),
      [['Replace the package', `/admin/courses/${COURSE_ID}/package`]],
    ],
  ])('offers what fits %s', (_name, course, offered) => {
    show({ view: { kind: 'course', course } });
    expect(uploads()).toEqual(offered);
  });

  it('lets a course with a package be published', () => {
    show({ view: { kind: 'course', course: aPackageCourse('scorm', { published: false }) } });
    expect(button(TO_PUBLISH)).toBeTruthy();
  });
});

describe('publishing', () => {
  const draft = { kind: 'course', course: aCourse({ published: false }) } as const;

  it('is done in the last step, which shows the course first', () => {
    show({ view: draft });
    expect(button(/^Publish/)).toBeNull();
    fireEvent.click(button(TO_PUBLISH) as HTMLElement);
    expect(router.push).toHaveBeenCalledWith(`/admin/courses/${COURSE_ID}/publish`);
    expect(publishCourseAction).not.toHaveBeenCalled();
  });

  it('is not offered for a video without its length, or a course with nothing in it', () => {
    const video = aVideo({ published: false });
    const content = { ...video.content, durationSeconds: null } as typeof video.content;
    show({ view: { kind: 'course', course: { ...video, content } } });
    expect(button(TO_PUBLISH)).toBeNull();
    expect(screen.getByRole('link', { name: 'Add the length' })).toBeTruthy();
    cleanup();
    show({ view: { kind: 'course', course: aCourse({ published: false, content: null }) } });
    expect(button(TO_PUBLISH)).toBeNull();
    expect(screen.getByRole('link', { name: 'Add content' }).getAttribute('href')).toBe(
      `/admin/courses/${COURSE_ID}/content`,
    );
  });

  it('says at the top who does not see the draft, with the way to publish it', () => {
    show({ view: draft, counts: { learners: 2, completed: 0 } });
    expect(screen.getByText('Not visible to 2 learners.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Publish' }).getAttribute('href')).toBe(
      `/admin/courses/${COURSE_ID}/publish`,
    );
  });

  it('says it together with what is missing, and offers no publishing until that is there', () => {
    const empty = aCourse({ published: false, content: null });
    show({ view: { kind: 'course', course: empty }, counts: { learners: 3, completed: 1 } });
    const said = screen.getByText('Not visible to 2 of 3 learners.');
    expect(said.parentElement?.textContent).toContain('This course has nothing to open yet.');
    expect(screen.queryByRole('link', { name: 'Publish' })).toBeNull();
  });

  it('says nothing of the kind for a draft nobody has, or a published course', () => {
    show({ view: draft, counts: { learners: 0, completed: 0 } });
    expect(screen.queryByText(/Not visible/)).toBeNull();
    cleanup();
    show({ counts: { learners: 2, completed: 0 } });
    expect(screen.queryByText(/Not visible/)).toBeNull();
  });

  it('asks before it unpublishes', async () => {
    vi.mocked(publishCourseAction).mockResolvedValue({ kind: 'done', state: 'ready' });
    show();
    openTab(/^Details/);
    chooseCourseAction('Unpublish');
    expect(publishCourseAction).not.toHaveBeenCalled();
    const dialog = within(screen.getByRole('alertdialog'));
    fireEvent.click(dialog.getByRole('button', { name: 'Unpublish' }));
    await waitFor(() => expect(banner().getByText(/^Unpublished\. /)).toBeTruthy());
    await waitFor(() => expect(document.activeElement).toBe(more()));
    expect(publishCourseAction).toHaveBeenCalledWith(COURSE_ID, false);
  });

  it('says how many people keep a place on a date, in a course with classroom sessions', async () => {
    vi.mocked(readSignedUp).mockResolvedValue({ one: 2, other: 1 });
    show({ sessions: <p>Dates</p> });
    expect(readSignedUp).not.toHaveBeenCalled();
    chooseCourseAction('Unpublish');
    expect(await screen.findByText(new RegExp(keptText(3)))).toBeTruthy();
    expect(readSignedUp).toHaveBeenCalledWith(COURSE_ID);
  });

  it('says nothing of dates where the course has none', () => {
    show();
    chooseCourseAction('Unpublish');
    expect(screen.getByText(PUBLISH_COPY.unpublishBody)).toBeTruthy();
    expect(readSignedUp).not.toHaveBeenCalled();
  });

  it.each([
    ['that it did', { kind: 'done', state: 'ready' }, 'status'],
    ['why it did not', { kind: 'unreachable' }, 'alert'],
  ] as const)('brings into view %s', async (_what, result, role) => {
    vi.mocked(publishCourseAction).mockResolvedValue(result);
    show();
    openTab(/^Details/);
    expect(reveal).not.toHaveBeenCalled();
    unpublish();
    await waitFor(() => expect(reveal).toHaveBeenCalledTimes(1));
    expect(reveal).toHaveBeenCalledWith({ block: 'nearest' });
    const said = banner()
      .getByText(role === 'status' ? /^Unpublished/ : /could not be reached/)
      .closest('[role]')!;
    expect(said.getAttribute('role')).toBe(role);
    expect(said.textContent).not.toBe('');
    expect(reveal.mock.contexts).toEqual([said]);
  });

  it('brings it into view again when the page grows above it: a draft says who does not see it', async () => {
    vi.mocked(publishCourseAction).mockResolvedValue({ kind: 'done', state: 'ready' });
    const counts = { learners: 2, completed: 0 };
    const { rerender } = show({ counts });
    openTab(/^Details/);
    unpublish();
    await waitFor(() => expect(reveal).toHaveBeenCalledTimes(1));
    const draft = aCourse({ published: false });
    rerender(<CourseScreen {...SHOWN} counts={counts} view={{ kind: 'course', course: draft }} />);
    expect(screen.getByText(/^Not visible/)).toBeTruthy();
    expect(reveal).toHaveBeenCalledTimes(2);
  });

  it('leaves the page where it is when someone comes back to an old answer', async () => {
    vi.mocked(publishCourseAction).mockResolvedValue({ kind: 'done', state: 'ready' });
    show();
    openTab(/^Details/);
    unpublish();
    await waitFor(() => expect(reveal).toHaveBeenCalledTimes(1));
    openTab(/^People/);
    openTab(/^Details/);
    expect(screen.getByText(/^Unpublished\. /)).toBeTruthy();
    expect(reveal).toHaveBeenCalledTimes(1);
  });
});

describe('what the page does not wait for', () => {
  it('says how many learners there are once that is known', async () => {
    show({ learners: MORE, learnerCount: Promise.resolve(24) });
    expect(tab(/^People/).textContent).toBe('People');
    await waitFor(() => expect(tab(/^People/).textContent).toContain('24'));
  });

  it('goes without the number when it could not be read', async () => {
    show({ learners: MORE, learnerCount: Promise.reject(new Error('down')) });
    await waitFor(() => expect(tab(/^People/).textContent).toBe('People'));
  });

  it.each([
    ['unreachable', /could not be reached/],
    ['forbidden', /Your roles may have changed/],
  ] as const)('shows an unpublish refusal on every tab: %s', async (kind, words) => {
    vi.mocked(publishCourseAction).mockResolvedValue({ kind });
    show();
    openTab(/^Details/);
    chooseCourseAction('Unpublish');
    const dialog = within(screen.getByRole('alertdialog'));
    fireEvent.click(dialog.getByRole('button', { name: 'Unpublish' }));
    await waitFor(() => expect(document.activeElement).toBe(more()));
    for (const name of [/^Course/, /^People/, /^Details/]) {
      openTab(name);
      expect(banner().getByRole('alert').textContent).toMatch(words);
    }
  });
});

describe('the link for learners', () => {
  const link = `${window.location.origin}/courses/${COURSE_ID}`;
  const copyWith = (writeText: () => Promise<void>, changes: Partial<CourseScreenProps> = {}) => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    show(changes);
    fireEvent.click(button('Copy link') as HTMLElement);
  };
  afterEach(() => vi.unstubAllGlobals());

  it('is copied from the page of a published course', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    copyWith(writeText);
    await waitFor(() => expect(button('Link copied')).toBeTruthy());
    expect(writeText).toHaveBeenCalledWith(link);
  });

  it('has the address of the company where it has one', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    copyWith(writeText, { address: 'north-1' });
    const own = `${window.location.origin}/north-1/courses/${COURSE_ID}`;
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(own));
  });

  it('is said where the browser does not copy it', async () => {
    copyWith(() => Promise.reject(new Error('not allowed')));
    await waitFor(() => expect(screen.getByText(new RegExp(`${link}$`))).toBeTruthy());
    expect(button('Copy link')).toBeTruthy();
  });

  it('is not there for a draft, which learners cannot open', () => {
    show({ view: { kind: 'course', course: aCourse({ published: false }) } });
    expect(button('Copy link')).toBeNull();
  });
});

describe('removing a learner', () => {
  const askToRemove = () => {
    openTab(/^People/);
    fireEvent.click(screen.getByRole('button', { name: 'Grace Mbeki' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove from course' }));
  };
  it('asks first, then says what was kept', async () => {
    vi.mocked(removeLearnerAction).mockResolvedValue({ kind: 'done' });
    show();
    askToRemove();
    expect(removeLearnerAction).not.toHaveBeenCalled();
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }),
    );
    await waitFor(() => expect(screen.getByText(/Grace Mbeki was removed/)).toBeTruthy());
    expect(router.refresh).toHaveBeenCalled();
  });

  it('says so when an enrolment rule keeps them enrolled', async () => {
    vi.mocked(removeLearnerAction).mockResolvedValue({ kind: 'kept' });
    show();
    askToRemove();
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }),
    );
    await waitFor(() => expect(screen.getByText(/Grace Mbeki is still enrolled/)).toBeTruthy());
    expect(screen.queryByText(/was removed/)).toBeNull();
  });
});

describe('a course made of modules', () => {
  const divided = aCourse({
    content: null,
    published: false,
    moduleCounts: { modules: 2, items: 2 },
  });
  const content = { kind: 'modules', modules: theModules() } as const;
  const edit = `/admin/courses/${COURSE_ID}/content`;
  const showDivided = (changes: Partial<CourseScreenProps> = {}) =>
    show({ view: { kind: 'course', course: divided }, content, ...changes });
  const linkTo = (name: string) => screen.queryByRole('link', { name })?.getAttribute('href');

  it('shows each module with its items, and leads to where they are changed', () => {
    showDivided();
    const curriculum = within(screen.getByRole('region', { name: 'Curriculum' }));
    expect(curriculum.getAllByRole('heading').map((one) => one.textContent)).toEqual([
      expect.stringMatching(/^1Module 1\. The basics.*2 lessons$/),
      expect.stringMatching(/^2Module 2\. Practice0 lessons$/),
    ]);
    expect(curriculum.queryAllByRole('listitem')).toHaveLength(0);
    fireEvent.click(curriculum.getByRole('button', { name: /The basics/ }));
    expect(curriculum.getAllByRole('listitem')).toHaveLength(2);
    expect(curriculum.getByText('A short read.')).toBeTruthy();
    expect(curriculum.getByText('Nothing in this module yet.')).toBeTruthy();
    expect(linkTo('Edit content')).toBe(edit);
    expect(screen.queryByRole('link', { name: /package/ })).toBeNull();
    expect(button(TO_PUBLISH)).toBeTruthy();
  });

  it('can be published only once each video has its length', () => {
    const video = {
      kind: 'video',
      url: 'https://media.example.org/a.mp4',
      file: null,
      durationSeconds: null,
      completionPercent: 90,
    } as const;
    const items = [anItem(1, 'A clip', { content: video })];
    const modules = theModules({ modules: [{ id: moduleId(1), title: 'One', items }] });
    showDivided({ content: { kind: 'modules', modules } });
    expect(button(TO_PUBLISH)).toBeNull();
    expect(linkTo('Add the length')).toBe(edit);
  });

  it('says so when its modules cannot be read, and not that it is empty', () => {
    showDivided({ content: { kind: 'problem', problem: { kind: 'error', requestId: 'req-9' } } });
    expect(screen.queryByText('Nothing in this course yet.')).toBeNull();
    expect(screen.getByText('req-9')).toBeTruthy();
    expect(linkTo('Edit content')).toBeUndefined();
    openTab(/^Details/);
    const details = within(screen.getByRole('group', { name: 'Course details' }));
    expect(details.getByText('Lessons').nextSibling?.textContent).toBe('2');
  });

  it('shows a course of one part as its modules were read, and what is known of it when not', () => {
    const view = { kind: 'course', course: aCourse({ content: aPage('before') }) } as const;
    const items = [anItem(1, 'Safety', { content: aPage('now') })];
    const modules = theModules({ modules: [{ id: COURSE_ID, title: null, items }] });
    showDivided({ view, content: { kind: 'modules', modules } });
    expect(screen.getByRole('link', { name: /example\.org\/now/ })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /example\.org\/before/ })).toBeNull();
    cleanup();
    showDivided({
      view,
      content: { kind: 'problem', problem: { kind: 'error', requestId: null } },
    });
    expect(screen.getByRole('link', { name: /example\.org\/before/ })).toBeTruthy();
    expect(button('Try again')).toBeNull();
  });

  it('leads an empty course to its content, and back to an upload that was not finished', () => {
    const empty = aCourse({ content: null, published: false });
    const modules = theModules({ revision: 0, modules: [] });
    showDivided({
      view: { kind: 'course', course: empty },
      content: { kind: 'modules', modules },
    });
    expect(linkTo('Add content')).toBe(edit);
    expect(linkTo('Upload a video')).toBe(edit.replace(/content$/, 'video'));
    expect(linkTo('Upload a package')).toBe(edit.replace(/content$/, 'package'));
  });

  it('has no video to upload once it is divided, also with nothing in its modules', () => {
    const divided = aCourse({
      content: null,
      published: false,
      moduleCounts: { modules: 1, items: 0 },
    });
    const modules = theModules({ modules: [{ id: moduleId(1), title: 'One', items: [] }] });
    showDivided({
      view: { kind: 'course', course: divided },
      content: { kind: 'modules', modules },
    });
    expect(linkTo('Add content')).toBe(edit);
    expect(linkTo('Upload a video')).toBeUndefined();
  });

  it('offers no change of modules for a course from before that people have started', () => {
    showDivided({
      view: { kind: 'course', course: aCourse() },
      content: { kind: 'modules', modules: theModules({ canChange: false }) },
    });
    expect(linkTo('Edit content')).toBeUndefined();
    openTab(/^Details/);
    expect(linkTo('Edit details')).toBe(`/admin/courses/${COURSE_ID}/edit`);
  });
});
