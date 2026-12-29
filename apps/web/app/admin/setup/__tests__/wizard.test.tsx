import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { changeLookAction, changePictureAction } from '../../(shell)/brand/_screen/actions';
import { shrinkFor } from '../../(shell)/brand/_screen/shrink';
import { UNSURE_MESSAGE } from '../../_ui/state-copy';
import {
  addSampleAction,
  finishSetup,
  inviteTeamAction,
  saveSetup,
  unassignedAction,
} from '../actions';
import { setupOpenedCookie } from '../first-visit';
import {
  button,
  COMPANY,
  DONE,
  followHistory,
  FRESH,
  heading,
  openWizard,
  PLAIN,
  press,
  radio,
} from './kit';

const tap = vi.hoisted(() => ({ ms: 0 }));
vi.mock('../../_ui/double-tap', () => ({
  get DOUBLE_TAP_MS() {
    return tap.ms;
  },
}));
vi.mock('next/navigation', async () => (await import('./navigation')).navigationMock);
vi.mock('../actions', () => ({
  saveSetup: vi.fn(),
  finishSetup: vi.fn(),
  addSampleAction: vi.fn(),
  inviteTeamAction: vi.fn(),
  unassignedAction: vi.fn(),
}));
vi.mock('../../(shell)/brand/_screen/actions', () => ({
  changeLookAction: vi.fn(),
  changePictureAction: vi.fn(),
}));
vi.mock('../../(shell)/brand/_screen/shrink', () => ({ shrinkFor: vi.fn() }));

const CONTENT = 'Start with a course';
const COURSE = '5b1f6a0e-6d0f-4b43-8a51-0c6a1c7a0002';
const PEOPLE = 'Invite your team';
const READY = 'Your LMS is ready';
const INK = { mainColor: '#1D2424', accentColor: '#D9A73E' };
const ways = () =>
  screen.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')]);
const nothingSaved = () => {
  for (const action of [saveSetup, changeLookAction, addSampleAction]) {
    expect(action).not.toHaveBeenCalled();
  }
  expect(inviteTeamAction).not.toHaveBeenCalled();
};

beforeEach(() => {
  tap.ms = 0;
  vi.resetAllMocks();
  followHistory();
  vi.mocked(finishSetup).mockResolvedValue({ kind: 'saved', setup: DONE });
  vi.mocked(addSampleAction).mockResolvedValue({ kind: 'added', course: COURSE });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it.each(['', 'sign-in', 'other', 'ready', 'ready&step=content'])(
  'starts with the brand for "%s" and leaves the focus alone',
  (step) => {
    openWizard(step);
    expect(heading().textContent).toBe('Make it yours');
    expect(heading()).not.toBe(document.activeElement);
    // The name was given at sign-up, so nobody is asked twice.
    expect(screen.queryByRole('textbox', { name: 'Company name' })).toBeNull();
  },
);

it('counts opening setup as the first visit, so Home does not bring the person back', () => {
  openWizard();
  expect(document.cookie).toContain(`${setupOpenedCookie(COMPANY)}=1`);
});

it('can be skipped from start to end, saving nothing but that setup is done', async () => {
  openWizard();
  for (const next of [CONTENT, PEOPLE, READY]) {
    press('Skip');
    await waitFor(() => expect(heading().textContent).toBe(next));
    await waitFor(() => expect(heading()).toBe(document.activeElement));
  }
  nothingSaved();
  expect(finishSetup).toHaveBeenCalledExactlyOnceWith(COMPANY);
  expect(screen.getByText('learn.example.org/north-school')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Open my LMS' }).getAttribute('href')).toBe('/admin');
});

it('forgets a color that was only tried when the step is skipped', () => {
  openWizard();
  fireEvent.click(radio('Black'));
  press('Skip');
  press('Back');
  expect(radio('Teal').checked).toBe(true);
  nothingSaved();
});

it('wears a color from the moment it is picked, and the standard one again after Skip', () => {
  openWizard();
  const worn = () => getComputedStyle(heading()).color;
  const standard = worn();
  fireEvent.click(radio('Black'));
  expect(worn()).not.toBe(standard);
  press('Skip');
  expect(worn()).toBe(standard);
});

it('saves a chosen color once Continue is pressed', async () => {
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'done', brand: { ...PLAIN, look: INK } });
  openWizard();
  fireEvent.click(radio('Black'));
  expect(changeLookAction).not.toHaveBeenCalled();
  press('Continue');
  await waitFor(() => expect(heading().textContent).toBe(CONTENT));
  expect(changeLookAction).toHaveBeenCalledExactlyOnceWith(
    { mainColor: INK.mainColor },
    INK.accentColor,
  );
});

type Body = Awaited<ReturnType<typeof shrinkFor>>;
const BODY = { contentType: 'image/webp', data: 'UklGRg==' } as const;
const LATER = { contentType: 'image/webp', data: 'UklGRh==' } as const;

/** A large picture, still being read until `read` is called. */
function chooseLogo(): (body: Body) => void {
  let read: (body: Body) => void = () => undefined;
  vi.mocked(shrinkFor).mockReturnValueOnce(new Promise((resolve) => (read = resolve)));
  const file = new File(['x'], 'logo.png', { type: 'image/png' });
  fireEvent.change(screen.getByLabelText('Upload a logo', { selector: 'input' }), {
    target: { files: [file] },
  });
  return (body) => read(body);
}

it('waits for a logo that is still being read before it saves and goes on', async () => {
  const brand = { ...PLAIN, logo: '/brand/logo?v=1' };
  vi.mocked(changePictureAction).mockResolvedValue({ kind: 'done', brand });
  openWizard();
  const read = chooseLogo();
  press('Continue');
  await waitFor(() => expect(button('Skip').disabled).toBe(true));
  expect(heading().textContent).toBe('Make it yours');
  read(BODY);
  await waitFor(() => expect(heading().textContent).toBe(CONTENT));
  expect(changePictureAction).toHaveBeenCalledExactlyOnceWith('logo', BODY);
});

it.each([
  ['chosen before Continue', false],
  ['chosen while Continue waits for the first', true],
])('saves the logo that was chosen last, %s', async (_when, waits) => {
  const brand = { ...PLAIN, logo: '/brand/logo?v=2' };
  vi.mocked(changePictureAction).mockResolvedValue({ kind: 'done', brand });
  openWizard();
  const first = chooseLogo();
  if (waits) {
    press('Continue');
  }
  const second = chooseLogo();
  if (waits) {
    first(BODY);
    await waitFor(() => expect(button('Skip').disabled).toBe(true));
  } else {
    press('Continue');
  }
  expect(changePictureAction).not.toHaveBeenCalled();
  second(LATER);
  await waitFor(() => expect(heading().textContent).toBe(CONTENT));
  first(BODY);
  expect(changePictureAction).toHaveBeenCalledExactlyOnceWith('logo', LATER);
  press('Back');
  expect(document.body.innerHTML).toContain(brand.logo);
  expect(document.body.innerHTML).not.toContain(BODY.data);
});

it('stays and says so when that logo cannot be read', async () => {
  openWizard();
  const read = chooseLogo();
  press('Continue');
  read(null);
  await waitFor(() => expect(screen.getByRole('alert').textContent).not.toBe(''));
  expect(heading().textContent).toBe('Make it yours');
  expect(changePictureAction).not.toHaveBeenCalled();
});

it('forgets a logo that was still being read when the step was skipped', async () => {
  openWizard();
  const read = chooseLogo();
  press('Skip');
  read(BODY);
  press('Back');
  press('Continue');
  await waitFor(() => expect(heading().textContent).toBe(CONTENT));
  expect(changePictureAction).not.toHaveBeenCalled();
});

it('stays on the brand and says so when the color could not be saved', async () => {
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'unreachable' });
  openWizard();
  fireEvent.click(radio('Gold'));
  press('Continue');
  await waitFor(() => expect(screen.getByRole('alert').textContent).not.toBe(''));
  expect(heading().textContent).toBe('Make it yours');
  expect(radio('Gold').checked).toBe(true);
  press('Skip');
  expect(heading().textContent).toBe(CONTENT);
});

it.each([
  ['a new install', 'My organization'],
  ['one from before, still without a name', 'My organisation'],
])('asks %s for its name, and leaves setup open', async (_which, unnamed) => {
  const initial = { ...FRESH, slug: null, name: unnamed };
  const setup = { ...initial, name: 'Oak Hill', version: 1 };
  vi.mocked(saveSetup).mockResolvedValue({ kind: 'saved', setup });
  openWizard('', { initial });
  const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Company name' });
  expect(field.value).toBe('');
  fireEvent.change(field, { target: { value: 'x'.repeat(81) } });
  press('Continue');
  await waitFor(() => expect(field.getAttribute('aria-invalid')).toBe('true'));
  expect(field).toBe(document.activeElement);
  fireEvent.change(field, { target: { value: ' Oak Hill ' } });
  // The picture of the LMS follows the typing.
  expect(screen.getAllByText('Oak Hill').length).toBeGreaterThan(0);
  press('Continue');
  await waitFor(() => expect(heading().textContent).toBe(CONTENT));
  expect(saveSetup).toHaveBeenCalledExactlyOnceWith(COMPANY, {
    name: 'Oak Hill',
    previousName: unnamed,
    version: 0,
    finish: false,
  });
});

it('adds the sample course, and says so when it could not', async () => {
  vi.mocked(addSampleAction).mockResolvedValueOnce({ kind: 'failed' });
  openWizard('content');
  press('Continue');
  await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/could not be added/));
  vi.mocked(addSampleAction).mockResolvedValueOnce({ kind: 'refused' });
  press('Continue');
  await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/right company/));
  press('Continue');
  await waitFor(() => expect(heading().textContent).toBe(PEOPLE));
  expect(addSampleAction).toHaveBeenLastCalledWith(COMPANY);
  press('Skip');
  await waitFor(() => expect(heading().textContent).toBe(READY));
  expect(ways()).toEqual([
    ['Open the sample course', `/admin/courses/${COURSE}`],
    ['Open my LMS', '/admin'],
  ]);
});

it.each([
  ['the browser gets', () => Promise.reject(new Error('private'))],
  ['the server gets', () => Promise.resolve({ kind: 'unreachable' } as const)],
])('says that the sample may be there when %s no answer', async (_who, answer) => {
  vi.mocked(addSampleAction).mockImplementationOnce(answer);
  openWizard('content');
  press('Continue');
  await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(UNSURE_MESSAGE));
  press('Continue');
  await waitFor(() => expect(heading().textContent).toBe(PEOPLE));
});

it.each([
  ['live', /^Nobody has this course yet\.$/, 'Enroll people', '?enrol=1'],
  ['draft', /has to be published first\.$/, 'Publish the course', '/publish'],
] as const)(
  'says that nobody has the %s course, with the way on',
  async (found, said, way, end) => {
    vi.mocked(unassignedAction).mockResolvedValue(found);
    openWizard(`ready&course=${COURSE}`, { initial: DONE });
    expect(await screen.findByText(said)).toBeTruthy();
    expect(unassignedAction).toHaveBeenCalledWith(COMPANY, COURSE);
    expect(ways()).toEqual([
      [way, `/admin/courses/${COURSE}${end}`],
      ['Open the sample course', `/admin/courses/${COURSE}`],
      ['Open my LMS', '/admin'],
    ]);
  },
);

it.each([
  ['someone has it', () => Promise.resolve(null)],
  ['no answer comes', () => Promise.reject(new Error('private'))],
])('says nothing about who has the course when %s', async (_why, answer) => {
  vi.mocked(unassignedAction).mockImplementation(answer);
  openWizard(`ready&course=${COURSE}`, { initial: DONE });
  await waitFor(() => expect(unassignedAction).toHaveBeenCalled());
  await answer().catch(() => undefined);
  expect(screen.queryByText(/Nobody has/)).toBeNull();
  expect(ways()).toHaveLength(2);
});

it('does not ask who has a course when none was added', () => {
  openWizard('ready', { initial: DONE });
  expect(unassignedAction).not.toHaveBeenCalled();
});

it('takes nothing but the id of a course from the address', () => {
  openWizard('ready&course=../../evil', { initial: DONE });
  expect(ways()[0]).toEqual(['Open my LMS', '/admin']);
});

it('keeps "Create a course" through Back and a reload, and offers to make it at the end', async () => {
  openWizard('content');
  expect(screen.getAllByRole('radio')).toHaveLength(2);
  expect(radio('Try a sample course').checked).toBe(true);
  fireEvent.click(radio('Create a course'));
  press('Continue');
  expect(heading().textContent).toBe(PEOPLE);
  press('Back');
  expect(radio('Create a course').checked).toBe(true);
  press('Back');
  press('Continue');
  await waitFor(() => expect(heading().textContent).toBe(CONTENT));
  cleanup();
  openWizard(new URLSearchParams(location.search).toString().replace('step=', ''));
  expect(radio('Create a course').checked).toBe(true);
  press('Continue');
  press('Skip');
  await waitFor(() => expect(heading().textContent).toBe(READY));
  nothingSaved();
  expect(ways()).toEqual([
    ['Create my course', '/admin/courses/new'],
    ['Open my LMS', '/admin'],
  ]);
});

it('goes on with the usual way in when the course step is skipped', async () => {
  openWizard('content&start=create');
  press('Skip');
  press('Skip');
  await waitFor(() => expect(heading().textContent).toBe(READY));
  expect(ways().map(([words]) => words)).toEqual(['Open my LMS', 'Create a course']);
});

it('stays on People when setup could not be saved, and tries again', async () => {
  vi.mocked(finishSetup).mockResolvedValueOnce({ kind: 'failed' });
  openWizard('people');
  press('Skip');
  await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/try again/i));
  press('Skip');
  await waitFor(() => expect(heading().textContent).toBe(READY));
});

it('says that setup may be done when no answer came, and goes on after one more press', async () => {
  vi.mocked(finishSetup).mockRejectedValueOnce(new Error('private'));
  openWizard('people');
  press('Skip');
  await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(UNSURE_MESSAGE));
  press('Skip');
  await waitFor(() => expect(heading().textContent).toBe(READY));
});

it('does not take the second half of a double tap for an answer', () => {
  tap.ms = 60_000;
  openWizard('content');
  press('Back');
  press('Continue');
  expect(heading().textContent).toBe('Make it yours');
});
