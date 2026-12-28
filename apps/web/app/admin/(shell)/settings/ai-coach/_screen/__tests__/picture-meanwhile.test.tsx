import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import type { AiCoachView } from '../../../../../../_api/ai-coach';
import { shrink } from '../../../../brand/_screen/shrink';
import { changeCoachAction, changeCoachPictureAction } from '../actions';
import { AiCoachScreen } from '../AiCoachScreen';
import { COPY } from '../copy';

vi.mock('../../../../brand/_screen/shrink', () => ({ shrink: vi.fn() }));
vi.mock('../../../../brand/_screen/why-not', () => ({ whyNot: vi.fn() }));
vi.mock('../actions', () => ({ changeCoachAction: vi.fn(), changeCoachPictureAction: vi.fn() }));
vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../../test/next-navigation')).navigationMock,
);

const ENTRY = {
  key: 'ai-coach',
  label: 'AI coach',
  path: '/admin/settings/ai-coach',
  icon: 'chat',
  summary: 'The coach your people see.',
} as const;
const OURS = { contentType: 'image/png', data: 'AAAA' } as const;
const NONE: AiCoachView = {
  isOn: true,
  remembers: true,
  name: null,
  url: null,
  picture: null,
  version: null,
};
const withPicture = (version: string): AiCoachView => ({
  ...NONE,
  picture: `/learner-api/me/coach-picture?v=${version}`,
  version,
});
const [FIRST, THEIRS] = [withPicture('first'), withPicture('theirs')];

const show = (current: AiCoachView) =>
  renderInTheme(
    <AiCoachScreen
      entry={ENTRY as never}
      current={current}
      install={{ name: 'Coach', picture: null, url: null }}
    />,
  );
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const press = (name: string) => fireEvent.click(button(name));
const there = () => screen.getByRole('group', { name: COPY.thereNow });
const isGone = () => expect(screen.queryByRole('group', { name: COPY.thereNow })).toBeNull();
const answers = (result: object) =>
  vi.mocked(changeCoachPictureAction).mockResolvedValue(result as never);

async function choose(): Promise<void> {
  const file = new File(['x'], 'ada.png', { type: 'image/png' });
  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [file] } });
  await waitFor(() => expect(button(COPY.save).disabled).toBe(false));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(shrink).mockResolvedValue(OURS);
});
afterEach(cleanup);

describe('a picture of the coach that somebody else changed meanwhile', () => {
  it('is shown beside the one chosen here, and is replaced only on purpose', async () => {
    show(FIRST);
    await choose();
    answers({ kind: 'picture_changed', coach: THEIRS });
    press(COPY.save);
    expect(await screen.findByText(COPY.pictureChanged)).toBeTruthy();
    expect(changeCoachPictureAction).toHaveBeenCalledWith(OURS, 'first');
    expect(there().querySelector('img')?.getAttribute('src')).toBe(THEIRS.picture);
    expect(screen.getByRole('img', { name: 'Coach' }).getAttribute('src')).toContain(OURS.data);

    answers({ kind: 'done', coach: withPicture('ours') });
    press(COPY.replaceAnyway);
    expect(await screen.findByText(COPY.saved)).toBeTruthy();
    expect(changeCoachPictureAction).toHaveBeenLastCalledWith(OURS, 'theirs');
    isGone();
  });

  it('can be kept, and then nothing is left to save', async () => {
    show(FIRST);
    await choose();
    answers({ kind: 'picture_changed', coach: THEIRS });
    press(COPY.save);
    await screen.findByText(COPY.pictureChanged);
    press(COPY.keepTheirs);
    isGone();
    expect(screen.queryByText(COPY.pictureChanged)).toBeNull();
    expect(screen.getByRole('img', { name: 'Coach' }).getAttribute('src')).toBe(THEIRS.picture);
    expect(button(COPY.save).disabled).toBe(true);
  });

  it('is not removed by who never saw it', async () => {
    show(FIRST);
    press(COPY.removePicture);
    answers({ kind: 'picture_changed', coach: THEIRS });
    press(COPY.save);
    await screen.findByText(COPY.pictureChanged);
    expect(changeCoachPictureAction).toHaveBeenCalledWith(null, 'first');
    answers({ kind: 'done', coach: NONE });
    press(COPY.removeAnyway);
    expect(await screen.findByText(COPY.saved)).toBeTruthy();
    expect(changeCoachPictureAction).toHaveBeenLastCalledWith(null, 'theirs');
  });

  it('is told when it was removed, and the one chosen here can still be used', async () => {
    show(FIRST);
    await choose();
    answers({ kind: 'picture_changed', coach: NONE });
    press(COPY.save);
    await screen.findByText(COPY.pictureChanged);
    expect(within(there()).getByText(COPY.noneNow)).toBeTruthy();
    answers({ kind: 'done', coach: THEIRS });
    press(COPY.replaceAnyway);
    await screen.findByText(COPY.saved);
    expect(changeCoachPictureAction).toHaveBeenLastCalledWith(OURS, null);
  });

  it('is noticed, too, when the name was saved before it', async () => {
    show(FIRST);
    await choose();
    fireEvent.change(screen.getByLabelText(COPY.name), { target: { value: 'Ada' } });
    const named = { ...THEIRS, name: 'Ada' };
    vi.mocked(changeCoachAction).mockResolvedValue({ kind: 'done', coach: named });
    answers({ kind: 'unreachable' });
    press(COPY.save);
    await waitFor(() => expect(button(COPY.save)).toHaveProperty('disabled', false));
    answers({ kind: 'picture_changed', coach: named });
    press(COPY.save);
    await screen.findByText(COPY.pictureChanged);
    expect(vi.mocked(changeCoachPictureAction).mock.calls.map(([, seen]) => seen)).toEqual([
      'first',
      'first',
    ]);
    expect(changeCoachAction).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText<HTMLInputElement>(COPY.name).value).toBe('Ada');
  });

  it('is asked about no more once another file is chosen', async () => {
    show(FIRST);
    await choose();
    answers({ kind: 'picture_changed', coach: THEIRS });
    press(COPY.save);
    await screen.findByText(COPY.pictureChanged);
    await choose();
    isGone();
    answers({ kind: 'done', coach: withPicture('ours') });
    press(COPY.save);
    await screen.findByText(COPY.saved);
    expect(changeCoachPictureAction).toHaveBeenLastCalledWith(OURS, 'theirs');
  });
});
