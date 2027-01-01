import { MAX_MODULE_ITEMS } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../../../test/courses';
import { anItem, itemId, moduleId, theModules } from '../../../../../../../../test/modules';
import { renderInTheme } from '../../../../../../../../test/render';
import { applyChange } from '../../../changes';
import { draftOf, type Draft } from '../../../draft';
import { EDITOR_COPY } from '../../../editor-copy';
import { ModulesEditor } from '../../../ModulesEditor';
import { ADD_COPY, ADD_LABEL, ROW, TILE } from '../../add-copy';
import { PARTS_COPY as C, partsRefused } from '../parts-copy';

const api = vi.hoisted(() => ({ addPartsAction: vi.fn(), readStored: vi.fn() }));
vi.mock('../../../../_actions/add-parts', () => ({ addPartsAction: api.addPartsAction }));
vi.mock('../../../read-stored', () => ({ readStored: api.readStored }));
vi.mock('../../../../_library/pick/actions', () => ({ findItemsAction: vi.fn() }));
vi.mock('../../../../_cover/defaults', () => ({
  DEFAULT_PICTURES: [{ name: 'desk-forest', src: '/one.webp', shows: 'One' }],
}));
// Finding a course has tests of its own.
vi.mock('../../../../_assigned/CoursePicker', () => ({
  CoursePicker: ({ not, onPick }: { not?: string; onPick: (course: object) => void }) => (
    <button type="button" data-not={not} onClick={() => onPick(OTHER)}>
      Pick
    </button>
  ),
}));

const OTHER = { id: '11111111-1111-4111-8111-111111111119', title: 'Fire safety' };
const BEFORE = theModules();
const SOURCE = theModules({
  courseId: OTHER.id,
  revision: 2,
  modules: [
    {
      id: moduleId(7),
      title: 'Ladders',
      items: [anItem(71, 'Climb'), anItem(72, 'Carry', { hidden: true })],
    },
    { id: moduleId(8), title: 'Exits', items: [anItem(81, 'Find the exits')] },
  ],
});
/** Practice has the lesson, and the ladders are a module at the end. */
const AFTER = theModules({
  revision: 5,
  modules: [
    BEFORE.modules[0]!,
    { ...BEFORE.modules[1]!, items: [anItem(91, 'Find the exits')] },
    { id: moduleId(9), title: 'Ladders', items: [anItem(92, 'Climb'), anItem(93, 'Carry')] },
  ],
});

const packages = {
  courseId: COURSE_ID,
  note: null,
  isLive: false,
  ready: vi.fn(),
  take: vi.fn(),
  read: vi.fn(),
  refresh: vi.fn(),
};

function Held({ before = BEFORE }: { before?: typeof BEFORE }) {
  const [draft, setDraft] = useState<Draft>(draftOf(before));
  const apply = (change: Parameters<typeof applyChange>[1]) =>
    setDraft((now) => applyChange(now, change));
  return <ModulesEditor draft={draft} apply={apply} packages={packages} busy={false} />;
}

const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const box = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name });
const add = () => screen.getByRole<HTMLButtonElement>('button', { name: /^Add( \d+)? lessons?$/ });

async function pickCourse(): Promise<void> {
  await press(ROW.course);
  await press('Pick');
}
async function openStep(): Promise<void> {
  renderInTheme(<Held />);
  await press(EDITOR_COPY.addItemTo('Practice'));
  await pickCourse();
}

/** The page opens nothing for a full module, so its last lesson goes in while the dialog is open. */
async function fillTheModule(): Promise<void> {
  const items = Array.from({ length: MAX_MODULE_ITEMS - 1 }, (_, at) => anItem(200 + at, 'Full'));
  renderInTheme(<Held before={theModules({ modules: [{ ...BEFORE.modules[1]!, items }] })} />);
  await press(EDITOR_COPY.addItemTo('Practice'));
  await press(`${TILE.coach.name} ${TILE.coach.format}`);
  const value = 'https://coach.example.org/call';
  fireEvent.change(screen.getByRole('textbox', { name: ADD_COPY.link }), { target: { value } });
  await press(ADD_LABEL.coach);
  await press(ADD_COPY.back);
}

beforeEach(() => {
  vi.resetAllMocks();
  api.readStored.mockResolvedValue(SOURCE);
  packages.ready.mockResolvedValue({ ok: true, courseId: COURSE_ID, saved: null, revision: 4 });
});
afterEach(cleanup);

describe('adding from another course', () => {
  it('shows what is in the course, and leaves this one out of the list', async () => {
    await openStep();
    expect(screen.getByText('Pick').dataset.not).toBe(COURSE_ID);
    expect(await screen.findByRole('checkbox', { name: 'Ladders' })).toBeTruthy();
    expect(screen.getByText(C.copies)).toBeTruthy();
    expect(screen.getByText(C.hidden)).toBeTruthy();
    expect(add().disabled).toBe(true);
  });

  it('takes a module with its lessons and a single lesson, and then closes', async () => {
    api.addPartsAction.mockResolvedValue({ kind: 'added', modules: AFTER });
    await openStep();
    await screen.findByRole('checkbox', { name: 'Ladders' });
    await userEvent.click(box('Climb'));
    await userEvent.click(box('Ladders'));
    expect(box('Climb')).toMatchObject({ checked: true, disabled: true });
    await userEvent.click(box('Find the exits'));
    expect(screen.getByRole('dialog').textContent).toContain(C.mixed('Practice'));

    await userEvent.click(add());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api.addPartsAction).toHaveBeenCalledExactlyOnceWith(
      { courseId: COURSE_ID, moduleId: moduleId(2) },
      {
        fromCourseId: OTHER.id,
        fromRevision: 2,
        moduleIds: [moduleId(7)],
        itemIds: [itemId(81)],
        revision: 4,
        wasPublished: false,
      },
    );
    expect(packages.take).toHaveBeenCalledExactlyOnceWith(AFTER);
  });

  it('takes whole modules next to a full one, but no single lesson into it', async () => {
    await fillTheModule();
    await pickCourse();
    await screen.findByRole('checkbox', { name: 'Ladders' });
    await userEvent.click(box('Ladders'));
    expect(add().disabled).toBe(false);
    await userEvent.click(box('Find the exits'));
    expect(add().disabled).toBe(true);
  });

  it('shows the other course anew when it changed, with nothing chosen', async () => {
    const failure = {
      code: 'conflict' as const,
      status: 409,
      requestId: null,
      paths: ['body.fromRevision'],
    };
    api.addPartsAction.mockResolvedValue({ kind: 'refused', failure });
    await openStep();
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Exits' }));
    await userEvent.click(add());
    expect(await screen.findByText(partsRefused(failure))).toBeTruthy();
    await waitFor(() => expect(box('Exits').checked).toBe(false));
    expect(api.readStored).toHaveBeenCalledTimes(2);
    expect(packages.take).not.toHaveBeenCalled();
  });

  it('does not say it failed when no answer came, and shows the course as it is now', async () => {
    api.addPartsAction.mockRejectedValue(new Error('offline'));
    packages.read.mockResolvedValue(AFTER);
    await openStep();
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Exits' }));
    await userEvent.click(add());
    expect(await screen.findByText(C.lost)).toBeTruthy();
    expect(packages.take).toHaveBeenCalledExactlyOnceWith(AFTER);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('can be asked for again when the course did not load', async () => {
    api.readStored.mockResolvedValueOnce(null);
    await openStep();
    expect(await screen.findByText(C.failed)).toBeTruthy();
    await press(C.retry);
    expect(await screen.findByRole('checkbox', { name: 'Ladders' })).toBeTruthy();
  });

  it('closes and lets the page speak when this course could not be saved first', async () => {
    const tell = vi.fn();
    packages.ready.mockResolvedValue({ ok: false, tell });
    await openStep();
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Exits' }));
    await userEvent.click(add());
    await waitFor(() => expect(tell).toHaveBeenCalledOnce());
    expect(api.addPartsAction).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
