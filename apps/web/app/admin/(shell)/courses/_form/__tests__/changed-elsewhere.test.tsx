import { UpdateCourseBody } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, anUploadedVideo } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import type { Course } from '../../../../../_api/course-shape';
import { fetchCourse, updateCourse } from '../../../../../_api/courses';
import { askPictureAction, sendPictureAction } from '../../_actions/actions';
import { COVER_COPY } from '../../_cover/cover-copy';
import { ASK_EVERY_MS } from '../../_cover/useMaking';
import { shrink } from '../../../brand/_screen/shrink';
import { CourseForm } from '../CourseForm';
import { seenFormOf } from '../seen-form';

// What a course opens, told without the parts a change of it does not have.
const plainContent = vi.hoisted(() => (value: unknown) => {
  const { file, ...content } = (value ?? {}) as Record<string, unknown>;
  if (!('kind' in content)) {
    return value;
  }
  const { videoId } = (file ?? content) as { videoId?: string };
  const { kind, completionPercent } = content;
  // The length and the address of a file are no part of a change to it.
  return videoId ? [kind, completionPercent, videoId] : Object.entries(content).sort();
});
// Runs of spaces are none of the difference, as in the real one.
const plainText = vi.hoisted(
  () => (value: unknown) => JSON.stringify(value || null).replace(/[ \u00a0]+/g, ' '),
);
const isKept = vi.hoisted(
  () => (value: unknown) =>
    (value as { kind?: string } | null)?.kind === 'video' && !('url' in (value as object)),
);
interface Watched {
  completionPercent: number;
}
const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/admin/courses/1/edit',
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
// The form and the server action as they are. Only the API behind them is a stand-in.
vi.mock('../../_actions/actions', async () => {
  const { changeCourse } = await import('../../_actions/change');
  return {
    changeCourseAction: changeCourse,
    sendPictureAction: vi.fn(),
    askPictureAction: vi.fn(),
  };
});
vi.mock('../../../brand/_screen/shrink', () => ({ shrink: vi.fn() }));
const api = vi.hoisted(() => {
  let changes = 0;
  const later = () => new Date(Date.UTC(2027, 0, 1, 0, 0, (changes += 1))).toISOString();
  return { course: undefined as unknown, isLost: false, isDown: false, later };
});
vi.mock('../../../../../_api/courses', () => ({
  createCourse: vi.fn(),
  setCoursePublished: vi.fn(),
  fetchCourse: vi.fn(),
  // By the rule of the real one: a field that is neither what it was nor the new value is refused.
  updateCourse: vi.fn(async (_id: string, body: UpdateCourseBody) => {
    const { was = {}, ...changes } = UpdateCourseBody.parse(body);
    const noAnswer = { ok: false, kind: 'unavailable', reason: 'network' };
    if (api.isDown) {
      return noAnswer;
    }
    const now = api.course as Record<string, unknown>;
    const sent = Object.entries(changes).filter(([, value]) => value !== undefined);
    const same = (one: unknown, other: unknown) =>
      plainText(plainContent(one)) === plainText(plainContent(other));
    const paths = sent.flatMap(([field, value]) => {
      const before = was[field as keyof typeof was];
      const { videoId } = (before ?? {}) as { videoId?: string };
      const mine = isKept(value) ? { ...(value as object), videoId } : value;
      return field in was && !same(before, now[field]) && !same(mine, now[field]) ? [field] : [];
    });
    if (changes.coverPhoto && was.coverVersion !== undefined && now.coverVersion) {
      paths.push(...(was.coverVersion === now.coverVersion ? [] : ['coverVersion']));
    }
    if (paths.length > 0) {
      return { ok: false, kind: 'conflict', paths };
    }
    const cover = changes.coverPhoto ? { coverVersion: null } : {};
    const next = Object.fromEntries(
      sent.map(([field, value]) => [
        field,
        isKept(value)
          ? { ...(now[field] as object), completionPercent: (value as Watched).completionPercent }
          : value,
      ]),
    );
    api.course = { ...now, ...next, ...cover, updatedAt: api.later() };
    return api.isLost ? noAnswer : { ok: true, data: api.course };
  }),
}));

const stored = () => api.course as Course;
const elsewhere = (changes: Partial<Course>) => {
  api.course = { ...stored(), ...changes, updatedAt: api.later() };
};
const field = (name: string) => screen.getByRole('textbox', { name: new RegExp(`^${name}`) });
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const value = (name: string) => (field(name) as HTMLInputElement).value;
const message = () => screen.getByRole('alert').textContent;
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const save = () => press('Save changes');

async function addPicture(): Promise<void> {
  Element.prototype.scrollIntoView = vi.fn();
  vi.mocked(shrink).mockResolvedValue({ contentType: 'image/png', data: 'iVBORw0KGgo=' });
  await press(COVER_COPY.changeLabel);
  const input = document.querySelector<HTMLInputElement>('input[type=file]');
  await userEvent.upload(
    input as HTMLInputElement,
    new File(['x'], 'a.png', { type: 'image/png' }),
  );
}

/** Answers with a refresh of the page: the form stays open and is given the course as it is then. */
function open(course: Course, categories?: string[]): () => void {
  api.course = course;
  const form = () => <CourseForm {...seenFormOf(stored())} categories={categories} />;
  const { rerender } = renderInTheme(form());
  return () => rerender(form());
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchCourse).mockImplementation(async () => ({ ok: true, data: stored() }));
  api.isLost = false;
  api.isDown = false;
});
afterEach(cleanup);

describe('a course somebody else changed while its form was open', () => {
  const video = {
    kind: 'video',
    url: 'https://old.example.org/v.mp4',
    file: null,
    durationSeconds: 65,
    completionPercent: 80,
  } as const;

  it('keeps their new name when only the description was changed here', async () => {
    open(aCourse({ title: 'Price talk' }));
    elsewhere({ title: 'Price talk, second edition' });
    type('Description', 'How to talk about price');
    await save();
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(stored()).toMatchObject({
      title: 'Price talk, second edition',
      description: 'How to talk about price',
    });
  });

  it('saves nothing when both changed the name, and says what it is now', async () => {
    open(aCourse({ title: 'Price talk', objectives: [] }));
    elsewhere({ title: 'Price talk, second edition', objectives: ['Listen first'] });
    type('Course name', 'Talking about price');
    type('Description', 'Mine');
    await save();
    await waitFor(() => expect(message()).toContain('so nothing was saved.'));
    expect(message()).toContain('Course name is now “Price talk, second edition”.');
    expect(message()).toContain('Their other changes are in the form too.');
    expect(stored()).toMatchObject({
      title: 'Price talk, second edition',
      objectives: ['Listen first'],
    });
    expect(stored().description).not.toBe('Mine');
    expect(value('Course name')).toBe('Talking about price');
    expect(value('Description')).toBe('Mine');
    expect(router.push).not.toHaveBeenCalled();
  });

  it('puts what was typed in place of theirs once it is saved again', async () => {
    open(aCourse({ title: 'Price talk' }));
    elsewhere({ title: 'Theirs', category: 'Sales' });
    type('Course name', 'Mine');
    await save();
    await waitFor(() => expect(message()).toContain('Course name is now “Theirs”.'));
    await save();
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(stored()).toMatchObject({ title: 'Mine', category: 'Sales' });
  });

  it('brings the message into view each time, as it may start below the window', async () => {
    const seen: (string | null)[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      seen.push(this.textContent);
    };
    open(aCourse({ title: 'Price talk' }));
    type('Course name', 'Mine');
    for (const title of ['Theirs', 'Theirs, again']) {
      elsewhere({ title });
      await save();
      await waitFor(() => expect(seen.at(-1)).toContain(`Course name is now “${title}”.`));
    }
    expect(seen).toHaveLength(2);
  });

  it('asks again when it was changed once more in between', async () => {
    open(aCourse({ title: 'Price talk' }));
    elsewhere({ title: 'Theirs' });
    type('Course name', 'Mine');
    await save();
    await waitFor(() => expect(message()).toContain('“Theirs”'));
    elsewhere({ title: 'Theirs, again' });
    await save();
    await waitFor(() => expect(message()).toContain('“Theirs, again”'));
    expect(stored().title).toBe('Theirs, again');
  });

  it('is not named after a save of its own whose answer was lost', async () => {
    open(aCourse({ title: 'Price talk' }));
    api.isLost = true;
    type('Course name', 'Mine');
    await save();
    await waitFor(() => expect(message()).toContain('could not be reached'));
    api.isLost = false;
    await save();
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(message()).toBe('');
    expect(stored().title).toBe('Mine');
  });

  it('has its old name again when that is put back after a save whose answer was lost', async () => {
    open(aCourse({ title: 'Price talk' }));
    api.isLost = true;
    type('Course name', 'Mine');
    await save();
    await waitFor(() => expect(message()).toContain('could not be reached'));
    expect(stored().title).toBe('Mine');
    api.isLost = false;
    type('Course name', 'Price talk');
    await save();
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(stored().title).toBe('Price talk');
  });

  const NEW_NAME = { title: 'Mine' };
  it.each([
    ['failed and the next save of the name', false, () => type('Course name', 'Mine'), NEW_NAME],
    [
      'failed and the next save of the category',
      false,
      () => press('Safety'),
      { category: 'Safety' },
    ],
    ['is stored without an answer and the name', true, () => type('Course name', 'Mine'), NEW_NAME],
    [
      'is stored without an answer and the category',
      true,
      () => press('Safety'),
      { category: 'Safety' },
    ],
  ])('is not named when only the picture %s never arrived', async (_, isStored, change, mine) => {
    vi.mocked(sendPictureAction).mockImplementation(async () => {
      if (isStored) {
        elsewhere({ coverVersion: 'mine' });
      }
      return { kind: 'unreachable' };
    });
    open(aCourse({ title: 'Price talk', category: 'Sales' }), ['Safety', 'Sales']);
    type('Description', 'About it');
    await addPicture();
    await save();
    await waitFor(() => expect(message()).toContain('but not the picture'));

    api.isDown = true;
    await change();
    await save();
    await waitFor(() => expect(message()).toContain('could not be reached'));
    api.isDown = false;
    vi.mocked(sendPictureAction).mockResolvedValue({ kind: 'saved', id: stored().id });
    await save();
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(message()).toBe('');
    expect(stored()).toMatchObject({ description: 'About it', ...mine });
  });

  it.each([
    ['name', () => type('Course name', 'Mine'), NEW_NAME],
    ['category', () => press('Safety'), { category: 'Safety' }],
  ])(
    'is not named after a stored picture, a refused one and a lost %s',
    async (_, change, mine) => {
      vi.mocked(sendPictureAction).mockImplementationOnce(async () => {
        elsewhere({ coverVersion: 'mine' });
        return { kind: 'unreachable' };
      });
      open(aCourse({ title: 'Price talk', category: 'Sales' }), ['Safety', 'Sales']);
      type('Description', 'About it');
      await addPicture();
      await save();
      await waitFor(() => expect(message()).toContain('but not the picture'));
      vi.mocked(sendPictureAction).mockResolvedValueOnce({ kind: 'no_picture', why: 'Full.' });
      await save();
      await waitFor(() => expect(message()).toContain('Full.'));

      api.isDown = true;
      await change();
      await save();
      await waitFor(() => expect(message()).toContain('could not be reached'));
      api.isDown = false;
      vi.mocked(sendPictureAction).mockResolvedValue({ kind: 'saved', id: stored().id });
      await save();
      await waitFor(() => expect(router.push).toHaveBeenCalled());
      expect(stored()).toMatchObject({ description: 'About it', ...mine });
    },
  );

  it.each([
    ['text', () => type('Description', 'About it'), { description: 'About it' }],
    ['category', () => press('Safety'), { category: 'Safety' }],
  ])('is not named when a lost save of the %s was found stored', async (_, change, mine) => {
    vi.mocked(sendPictureAction).mockResolvedValue({ kind: 'unreachable' });
    open(aCourse({ title: 'Price talk', category: 'Sales' }), ['Safety', 'Sales']);
    await change();
    await addPicture();
    api.isLost = true;
    await save();
    await waitFor(() => expect(message()).toContain('could not be reached'));
    api.isLost = false;
    await save();
    await waitFor(() => expect(message()).toContain('but not the picture'));
    expect(updateCourse).toHaveBeenCalledTimes(1);

    api.isDown = true;
    type('Course name', 'Mine');
    await save();
    await waitFor(() => expect(message()).toContain('could not be reached'));
    api.isDown = false;
    vi.mocked(sendPictureAction).mockResolvedValue({ kind: 'saved', id: stored().id });
    await save();
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(stored()).toMatchObject({ title: 'Mine', ...mine });
  });

  it.each([
    ['two spaces', 'Ask  twice'],
    ['a fixed space', '10\u00a0% off'],
  ])('takes one line more below a line with %s, and the same save again', async (_, line) => {
    open(aCourse({ title: 'Price talk', objectives: [line] }));
    type('What will people learn', `${line}\nListen`);
    api.isLost = true;
    await save();
    await waitFor(() => expect(message()).toContain('could not be reached'));
    api.isLost = false;
    await save();
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(stored().objectives).toEqual([line.replace(/\s+/g, ' '), 'Listen']);
  });

  it('stores a line whose spaces were tidied', async () => {
    open(aCourse({ title: 'Price talk', objectives: ['Ask  twice', 'Listen'] }));
    type('What will people learn', 'Ask twice\nListen');
    await save();
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(stored().objectives).toEqual(['Ask twice', 'Listen']);
  });

  it('knows its own address again, saved without the last slash and an answer', async () => {
    open(aCourse({ title: 'Price talk', content: video }));
    api.isLost = true;
    type('Address', 'https://mine.example.org');
    await save();
    await waitFor(() => expect(message()).toContain('could not be reached'));
    api.isLost = false;
    type('Address', 'https://mine.example.org/My file.mp4');
    await save();
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(stored().content).toMatchObject({ url: 'https://mine.example.org/My%20file.mp4' });
  });

  it('has the old name I put back after a lost answer, though they changed the description', async () => {
    open(aCourse({ title: 'Price talk' }));
    api.isLost = true;
    type('Course name', 'Mine');
    await save();
    await waitFor(() => expect(message()).toContain('could not be reached'));
    api.isLost = false;
    elsewhere({ description: 'Theirs' });
    type('Course name', 'Price talk');
    type('Description', 'Mine too');
    await save();
    await waitFor(() => expect(message()).toContain('Description is now “Theirs”'));
    expect(message()).not.toContain('Course name');
    expect(value('Course name')).toBe('Price talk');
    await save();
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(stored()).toMatchObject({ title: 'Price talk', description: 'Mine too' });
  });

  it('has the category I chose after a clash about the name and a save that never arrived', async () => {
    open(aCourse({ title: 'Price talk', category: 'Sales' }), ['Safety', 'Sales']);
    elsewhere({ title: 'Theirs' });
    type('Course name', 'Mine');
    await save();
    await waitFor(() => expect(message()).toContain('Course name is now “Theirs”'));
    api.isDown = true;
    await press('Safety');
    await save();
    await waitFor(() => expect(message()).toContain('could not be reached'));
    api.isDown = false;
    await save();
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(stored()).toMatchObject({ title: 'Mine', category: 'Safety' });
  });

  it('is told of the category they chose, and takes mine once it is chosen again', async () => {
    open(aCourse({ title: 'Price talk', category: 'Sales' }), ['Field', 'Safety', 'Sales']);
    elsewhere({ category: 'Field' });
    await press('Safety');
    type('Description', 'Mine');
    await save();
    await waitFor(() => expect(message()).toContain('This course is in “Field” now'));
    expect(stored()).toMatchObject({ category: 'Field' });
    expect(value('Description')).toBe('Mine');
    await press('Safety');
    await save();
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(stored()).toMatchObject({ category: 'Safety', description: 'Mine' });
  });

  it('is told of both when the name and the category were changed, one after the other', async () => {
    open(aCourse({ title: 'Price talk', category: 'Sales' }), ['Field', 'Safety', 'Sales']);
    elsewhere({ title: 'Theirs', category: 'Field' });
    type('Course name', 'Mine');
    await press('Safety');
    await save();
    await waitFor(() => expect(message()).toContain('Course name is now “Theirs”'));
    await save();
    await waitFor(() => expect(message()).toContain('This course is in “Field” now'));
    expect(stored()).toMatchObject({ title: 'Theirs', category: 'Field' });
    await save();
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(stored()).toMatchObject({ title: 'Mine', category: 'Field' });
  });

  describe('and gave a picture of their own', () => {
    const [THEIRS, LATER] = [crypto.randomUUID(), crypto.randomUUID()];
    // A press outside of the pictures closes them.
    const pictures = async () => {
      Element.prototype.scrollIntoView = vi.fn();
      const group = { name: COVER_COPY.pictures };
      if (screen.queryByRole('radiogroup', group) === null) {
        await press(COVER_COPY.changeLabel);
      }
      return within(screen.getByRole('radiogroup', group));
    };
    const choosePhoto = async () => {
      await userEvent.click((await pictures()).getAllByRole('radio')[1] as HTMLElement);
    };
    const chooseTheirs = async () => {
      await userEvent.click((await pictures()).getByRole('radio', { name: COVER_COPY.own }));
    };
    const refused = () =>
      waitFor(() => expect(message()).toContain('Cover picture is now different.'));

    describe('after a made picture arrives', () => {
      const MADE = crypto.randomUUID();

      beforeEach(async () => {
        api.course = aCourse({ title: 'Price talk', coverVersion: null });
        vi.mocked(askPictureAction).mockResolvedValueOnce({ kind: 'made', coverVersion: MADE });
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        try {
          renderInTheme(
            <CourseForm
              {...seenFormOf(stored())}
              madePicture={{ available: true, state: 'making', problem: null }}
            />,
          );
          elsewhere({ coverVersion: MADE });
          await act(() => vi.advanceTimersByTimeAsync(ASK_EVERY_MS));
        } finally {
          vi.useRealTimers();
        }
        expect(screen.getByRole('img', { name: /^Cover picture/ }).getAttribute('src')).toContain(
          MADE,
        );
      });

      it('saves a photo on the second try after another upload replaces it', async () => {
        await choosePhoto();
        type('Description', 'Mine');
        elsewhere({ coverVersion: THEIRS });
        await save();
        await refused();
        expect(stored().coverVersion).toBe(THEIRS);
        expect(screen.queryByRole('button', { name: 'Keep their picture' })).toBeNull();
        await save();
        await waitFor(() => expect(updateCourse).toHaveBeenCalledTimes(2));
        expect(vi.mocked(updateCourse).mock.calls[1]?.[1].was?.coverVersion).toBe(THEIRS);
        await waitFor(() => expect(router.push).toHaveBeenCalled());
        expect(stored()).toMatchObject({ coverVersion: null, description: 'Mine' });
        expect(stored().coverPhoto).toBeTruthy();
      });

      it('retries a refused upload against the replacement and keeps the saved details', async () => {
        await addPicture();
        type('Description', 'Mine');
        vi.mocked(sendPictureAction).mockImplementationOnce(async () => {
          elsewhere({ coverVersion: THEIRS });
          return { kind: 'changed_meanwhile', now: seenFormOf(stored()) };
        });
        await save();
        await refused();
        expect(sendPictureAction).toHaveBeenCalledWith(
          stored().id,
          expect.objectContaining({ coverVersion: MADE }),
        );
        expect(message()).toContain('Your other changes are saved');
        expect(screen.getByRole('button', { name: 'Keep their picture' })).toBeTruthy();
        vi.mocked(sendPictureAction).mockResolvedValueOnce({ kind: 'saved', id: stored().id });
        await save();
        await waitFor(() => expect(router.push).toHaveBeenCalled());
        expect(sendPictureAction).toHaveBeenLastCalledWith(
          stored().id,
          expect.objectContaining({ coverVersion: THEIRS, data: 'iVBORw0KGgo=' }),
        );
        expect(stored().description).toBe('Mine');
        expect(updateCourse).toHaveBeenCalledTimes(1);
      });

      it('reports only the name conflict when a photo replaces the same made picture', async () => {
        await choosePhoto();
        type('Course name', 'Mine');
        elsewhere({ title: 'Theirs' });
        await save();
        await waitFor(() => expect(message()).toContain('Course name is now “Theirs”'));
        expect(message()).not.toContain('Cover picture is now different.');
        expect(value('Course name')).toBe('Mine');
      });
    });

    it('offers the saved picture separately and drops the pending file when it is kept', async () => {
      open(aCourse({ title: 'Price talk', coverVersion: LATER }));
      await addPicture();
      // It would be their own.
      expect(screen.queryByRole('button', { name: 'Keep their picture' })).toBeNull();
      type('Course name', 'Mine');
      elsewhere({ title: 'Theirs', coverVersion: THEIRS });
      await save();
      await refused();
      const keep = screen.getByRole('button', { name: 'Keep their picture' });
      expect(keep.querySelector('img')?.getAttribute('src')).toContain(THEIRS);
      await press('Keep their picture');
      expect(screen.getByRole('img', { name: /^Cover picture/ }).getAttribute('src')).toContain(
        THEIRS,
      );
      await save();
      await waitFor(() => expect(router.push).toHaveBeenCalled());
      expect(stored()).toMatchObject({ title: 'Mine', coverVersion: THEIRS });
      expect(sendPictureAction).not.toHaveBeenCalled();
    });

    it('asks before replacing a picture saved between the details and the upload', async () => {
      open(aCourse({ title: 'Price talk' }));
      await addPicture();
      type('Description', 'Mine');
      vi.mocked(sendPictureAction).mockImplementationOnce(async () => {
        elsewhere({ coverVersion: THEIRS });
        return { kind: 'changed_meanwhile', now: seenFormOf(stored()) };
      });
      await save();
      await refused();
      expect(message()).toContain('Your other changes are saved');
      expect(message()).not.toContain('nothing was saved');
      expect(sendPictureAction).toHaveBeenCalledWith(
        stored().id,
        expect.objectContaining({ coverVersion: null }),
      );
      expect(stored().description).toBe('Mine');
      vi.mocked(sendPictureAction).mockResolvedValueOnce({ kind: 'saved', id: stored().id });
      await save();
      await waitFor(() => expect(router.push).toHaveBeenCalled());
      expect(sendPictureAction).toHaveBeenLastCalledWith(
        stored().id,
        expect.objectContaining({ coverVersion: THEIRS }),
      );
      expect(updateCourse).toHaveBeenCalledTimes(1);
    });

    it('keeps theirs until my photo is saved again', async () => {
      open(aCourse({ title: 'Price talk' }));
      elsewhere({ coverVersion: THEIRS });
      await choosePhoto();
      type('Description', 'Mine');
      await save();
      await refused();
      expect(stored()).toMatchObject({ coverVersion: THEIRS });
      expect(value('Description')).toBe('Mine');
      await save();
      await waitFor(() => expect(router.push).toHaveBeenCalled());
      expect(stored()).toMatchObject({ coverVersion: null, description: 'Mine' });
      expect(stored().coverPhoto).toBeTruthy();
    });

    it('can be left as it is by choosing theirs', async () => {
      open(aCourse({ title: 'Price talk' }));
      elsewhere({ coverVersion: THEIRS });
      await choosePhoto();
      type('Description', 'Mine');
      await save();
      await refused();
      await chooseTheirs();
      await save();
      await waitFor(() => expect(router.push).toHaveBeenCalled());
      expect(stored()).toMatchObject({ coverVersion: THEIRS, description: 'Mine' });
      expect(stored().coverPhoto).toBeFalsy();
    });

    it('asks again when they uploaded another one in between', async () => {
      open(aCourse({ title: 'Price talk', coverVersion: THEIRS }));
      elsewhere({ coverVersion: LATER });
      await choosePhoto();
      await save();
      await refused();
      elsewhere({ coverVersion: crypto.randomUUID() });
      await save();
      await waitFor(() => expect(updateCourse).toHaveBeenCalledTimes(2));
      await refused();
      expect(router.push).not.toHaveBeenCalled();
    });

    it('asks also when the page was refreshed while the form was open', async () => {
      const course = aCourse({ title: 'Price talk', category: 'Sales' });
      const refresh = open(course, ['Field', 'Safety', 'Sales']);
      await choosePhoto();
      await press('Safety');
      elsewhere({ coverVersion: THEIRS, category: 'Field' });
      refresh();
      await save();
      await refused();
      expect(vi.mocked(updateCourse).mock.lastCall?.[1].was).toEqual({
        category: 'Sales',
        coverVersion: null,
      });
      await save();
      await waitFor(() => expect(message()).toContain('This course is in “Field” now'));
      expect(stored()).toMatchObject({ coverVersion: THEIRS, category: 'Field' });
    });

    it('is not named when a photo takes the place of the one that was seen', async () => {
      open(aCourse({ title: 'Price talk', coverVersion: THEIRS }));
      await choosePhoto();
      await save();
      await waitFor(() => expect(router.push).toHaveBeenCalled());
      expect(message()).toBe('');
      expect(stored().coverVersion).toBeNull();
    });

    describe('after an upload of my own whose answer was lost', () => {
      const SINCE = 'Cover picture is now different.';
      const loseUpload = async (cover: Partial<Course>) => {
        vi.mocked(sendPictureAction).mockImplementation(async () => {
          elsewhere(cover);
          return { kind: 'unreachable' };
        });
        await addPicture();
        await save();
        await waitFor(() => expect(message()).toContain('but not the picture'));
      };

      // Nobody can tell which of the two it is, so the words have to be true of both.
      it.each([
        ['mine, which was stored', false],
        ['theirs, uploaded after mine', true],
      ])('asks before a photo deletes %s', async (_, isTheirs) => {
        open(aCourse({ title: 'Price talk' }));
        await loseUpload({ coverVersion: LATER });
        if (isTheirs) {
          elsewhere({ coverVersion: THEIRS });
        }
        const { coverVersion } = stored();
        await choosePhoto();
        await save();
        await waitFor(() => expect(message()).toContain(SINCE));
        expect(message()).toContain('This course was changed after you opened it');
        expect(message()).not.toMatch(/someone else|theirs/i);
        expect(stored()).toMatchObject({ coverVersion });
        await save();
        await waitFor(() => expect(router.push).toHaveBeenCalled());
        expect(stored().coverVersion).toBeNull();
        expect(stored().coverPhoto).toBeTruthy();
      });

      it('says that someone else was there when they changed the name as well', async () => {
        open(aCourse({ title: 'Price talk' }));
        await loseUpload({ coverVersion: LATER, title: 'Theirs' });
        type('Course name', 'Mine');
        await choosePhoto();
        await save();
        await waitFor(() => expect(message()).toContain('Course name is now “Theirs”'));
        expect(message()).toContain('Someone else changed this course meanwhile');
        expect(message()).toContain(SINCE);
        expect(message()).not.toContain('replace theirs');
      });

      it('asks nothing when no picture was stored', async () => {
        open(aCourse({ title: 'Price talk' }));
        await loseUpload({});
        await choosePhoto();
        await save();
        await waitFor(() => expect(router.push).toHaveBeenCalled());
        expect(message()).toBe('');
        expect(stored().coverPhoto).toBeTruthy();
      });
    });

    it('is named beside a name we both changed while a picture of mine waits to be sent', async () => {
      open(aCourse({ title: 'Price talk' }));
      await addPicture();
      type('Course name', 'Mine');
      elsewhere({ title: 'Theirs', coverVersion: THEIRS });
      await save();
      await waitFor(() => expect(message()).toContain('Course name is now “Theirs”'));
      await refused();
      expect(sendPictureAction).not.toHaveBeenCalled();
    });
  });

  it('keeps what was typed when the course cannot be read again', async () => {
    open(aCourse({ title: 'Price talk' }));
    elsewhere({ title: 'Theirs' });
    vi.mocked(fetchCourse).mockResolvedValue({ ok: false, kind: 'unavailable', reason: 'network' });
    type('Course name', 'Mine');
    await save();
    await waitFor(() => expect(message()).toContain('Save again in a moment.'));
    expect(value('Course name')).toBe('Mine');
    expect(stored().title).toBe('Theirs');
  });

  it('is told what it opens now when both gave it another address', async () => {
    open(aCourse({ title: 'Price talk', content: video }));
    elsewhere({ content: { ...video, url: 'https://theirs.example.org/v.mp4' } });
    type('Address', 'https://mine.example.org/v.mp4');
    await save();
    await waitFor(() =>
      expect(message()).toContain('What it opens is now “https://theirs.example.org/v.mp4”'),
    );
    expect(value('Address')).toBe('https://mine.example.org/v.mp4');
    await save();
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(stored().content).toMatchObject({ url: 'https://mine.example.org/v.mp4' });
  });

  it('has its old address again when that is put back after a lost answer', async () => {
    open(aCourse({ title: 'Price talk', content: video }));
    api.isLost = true;
    type('Address', 'https://mine.example.org/v.mp4');
    await save();
    await waitFor(() => expect(message()).toContain('could not be reached'));
    expect(stored().content).toMatchObject({ url: 'https://mine.example.org/v.mp4' });
    api.isLost = false;
    type('Address', video.url);
    await save();
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(stored().content).toMatchObject({ url: video.url });
  });

  describe('whose lessons they put in order', () => {
    const sectioned = aCourse({
      title: 'Price talk',
      content: null,
      moduleCounts: { modules: 2, items: 3 },
      inOrder: false,
    });
    const order = () => screen.getByRole('switch', { name: 'Lessons open in order' });
    const isOn = () => order().getAttribute('aria-checked') === 'true';
    const done = () => waitFor(() => expect(router.push).toHaveBeenCalled());

    it('keeps that when only the name was changed here', async () => {
      open(sectioned);
      elsewhere({ inOrder: true });
      type('Course name', 'Mine');
      await save();
      await done();
      expect(stored()).toMatchObject({ title: 'Mine', inOrder: true });
    });

    it('keeps that when a save without an answer is sent again', async () => {
      open(sectioned);
      type('Course name', 'Mine');
      api.isDown = true;
      await save();
      await waitFor(() => expect(message()).toContain('could not be reached'));
      api.isDown = false;
      await save();
      await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));
      expect(stored()).toMatchObject({ title: 'Mine', inOrder: false });
      expect(vi.mocked(updateCourse).mock.lastCall?.[1].inOrder).toBeUndefined();
    });

    it('shows it beside a name we both changed, and keeps it on the press that saves mine', async () => {
      open(sectioned);
      elsewhere({ title: 'Theirs', inOrder: true });
      type('Course name', 'Mine');
      await save();
      await waitFor(() => expect(message()).toContain('Course name is now “Theirs”'));
      expect(isOn()).toBe(true);
      await save();
      await done();
      expect(stored()).toMatchObject({ title: 'Mine', inOrder: true });
    });

    it('keeps mine on that press when I changed it too', async () => {
      open({ ...sectioned, inOrder: true });
      elsewhere({ title: 'Theirs' });
      type('Course name', 'Mine');
      await userEvent.click(order());
      await save();
      await waitFor(() => expect(message()).toContain('Course name is now “Theirs”'));
      expect(isOn()).toBe(false);
      await save();
      await done();
      expect(stored()).toMatchObject({ title: 'Mine', inOrder: false });
    });
  });

  describe('that plays an uploaded file, which they replaced', () => {
    const uploaded = { ...anUploadedVideo(), published: false };
    const file = (videoId: string, fileName: string) =>
      ({
        ...uploaded.content,
        file: { ...(uploaded.content as { file: object }).file, videoId, fileName },
      }) as Course['content'];
    const theirs = file('55555555-5555-4555-8555-555555555502', 'second.mp4');
    const percent = 'Done when they have watched';

    it.each([
      ['a link', () => type('Address', 'https://mine.example.org/v.mp4')],
      ['another share to watch', () => type(percent, '95')],
    ])('asks before %s goes over their file, and names it', async (_, change) => {
      open(uploaded);
      elsewhere({ content: theirs });
      change();
      await save();
      await waitFor(() =>
        expect(message()).toContain('What it opens is now “second.mp4”, an uploaded video'),
      );
      expect(stored().content).toEqual(theirs);
      expect(router.push).not.toHaveBeenCalled();
      elsewhere({ content: file('55555555-5555-4555-8555-555555555503', 'third.mp4') });
      await save();
      await waitFor(() => expect(message()).toContain('“third.mp4”'));
      await save();
      await waitFor(() => expect(router.push).toHaveBeenCalled());
      expect(message()).toBe('');
    });

    it('keeps it when only the name was changed here', async () => {
      open(uploaded);
      elsewhere({ content: theirs });
      type('Course name', 'Mine');
      await save();
      await waitFor(() => expect(router.push).toHaveBeenCalled());
      expect(stored()).toMatchObject({ title: 'Mine', content: theirs });
    });

    it('is not named after a save of its own whose answer was lost', async () => {
      open(uploaded);
      api.isLost = true;
      type(percent, '95');
      await save();
      await waitFor(() => expect(message()).toContain('could not be reached'));
      api.isLost = false;
      type(percent, '80');
      await save();
      await waitFor(() => expect(router.push).toHaveBeenCalled());
      expect(stored().content).toMatchObject({ ...uploaded.content, completionPercent: 80 });
    });
  });

  it('is gone when somebody deleted it', async () => {
    open(aCourse({ title: 'Price talk' }));
    vi.mocked(updateCourse).mockResolvedValueOnce({ ok: false, kind: 'not_found' });
    type('Course name', 'Mine');
    await save();
    await waitFor(() => expect(message()).toContain('no longer exists'));
  });
});
