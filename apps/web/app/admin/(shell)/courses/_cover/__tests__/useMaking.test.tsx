import type { MadePicture } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetOldPage, markOld } from '../../../../../_update/old-page';
import { renderInTheme } from '../../../../../../test/render';
import { askPictureAction, makePictureAction } from '../../_actions/actions';
import { COVER_COPY as C, MAKING_PROBLEMS } from '../cover-copy';
import { CoverPicker } from '../CoverPicker';
import { ASK_EVERY_MS, useMaking } from '../useMaking';
import { useReading } from '../useReading';

vi.mock('../../_actions/actions', () => ({
  askPictureAction: vi.fn(),
  makePictureAction: vi.fn(),
}));
vi.mock('../../../brand/_screen/shrink', () => ({ shrink: vi.fn() }));

const ID = '22222222-2222-4222-8222-222222222201';
const READY: MadePicture = { available: true, state: 'none', problem: null };
const onMade = vi.fn();
const onPhoto = vi.fn();

function Picker({ initial }: { initial: MadePicture | null }) {
  const reading = useReading(vi.fn());
  const making = useMaking(ID, initial, onMade, onPreview, 'v1');
  return (
    <CoverPicker
      title="Price talk"
      photo=""
      own={null}
      onPhoto={onPhoto}
      reading={reading}
      making={making}
    />
  );
}

const onPreview = vi.fn();

const show = (initial: MadePicture | null = READY) => {
  renderInTheme(<Picker initial={initial} />);
  fireEvent.click(screen.getByRole('button', { name: C.changeLabel }));
};
const tile = () => screen.queryByRole('button', { name: C.make });
const press = async () => {
  await act(async () => {
    fireEvent.click(tile() as HTMLElement);
    await Promise.resolve();
  });
};
const wait = () => act(() => vi.advanceTimersByTimeAsync(ASK_EVERY_MS));

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
  vi.mocked(makePictureAction).mockResolvedValue({
    kind: 'making',
    orderId: 'e30fe78a-69f2-4bf0-93a5-55b2b4c95a2b',
  });
  vi.mocked(askPictureAction).mockResolvedValue({ kind: 'making' });
});
it('stops asking for artwork once the page is old', async () => {
  show();
  await press();
  await wait();
  expect(askPictureAction).toHaveBeenCalledTimes(1);
  markOld();
  await wait();
  expect(askPictureAction).toHaveBeenCalledTimes(1);
});

afterEach(() => {
  forgetOldPage();
  cleanup();
  vi.useRealTimers();
});

describe('having a picture made', () => {
  it('is offered only where it can be done, and says whose key it uses', () => {
    show(null);
    expect(tile()).toBeNull();
    cleanup();
    show({ ...READY, available: false });
    expect(tile()).toBeNull();
    cleanup();
    show();
    expect(tile()).toBeTruthy();
    expect(screen.getByText(C.makeNote)).toBeTruthy();
    // Two full rows of three, with the two tiles.
    expect(screen.getAllByRole('radio')).toHaveLength(4);
    expect(makePictureAction).not.toHaveBeenCalled();
  });

  it('starts one, asks until it is there, and then stops asking', async () => {
    show();
    await press();
    expect(tile()?.getAttribute('aria-busy')).toBe('true');
    await press();
    expect(makePictureAction).toHaveBeenCalledExactlyOnceWith(ID);
    await wait();
    vi.mocked(askPictureAction).mockResolvedValue({ kind: 'made', coverVersion: 'v2' });
    await wait();
    expect(onMade).toHaveBeenCalledExactlyOnceWith('v2');
    expect(screen.getByText(C.made)).toBeTruthy();
    await wait();
    expect(askPictureAction).toHaveBeenCalledTimes(2);
  });

  it('keeps a generated picture in the form until a save', async () => {
    const orderId = 'e30fe78a-69f2-4bf0-93a5-55b2b4c95a2b';
    const picture = { contentType: 'image/webp', data: 'AQID' } as const;
    vi.mocked(makePictureAction).mockResolvedValueOnce({ kind: 'making', orderId });
    vi.mocked(askPictureAction).mockResolvedValueOnce({ kind: 'preview', picture });
    show();
    await press();
    await wait();
    expect(askPictureAction).toHaveBeenCalledExactlyOnceWith(ID, orderId);
    expect(onPreview).toHaveBeenCalledExactlyOnceWith(picture);
    expect(onMade).not.toHaveBeenCalled();
    expect(screen.getByText(C.preview)).toBeTruthy();
  });

  it('drops a pending preview on cancel and never resumes it with the old id', async () => {
    const orderId = 'e30fe78a-69f2-4bf0-93a5-55b2b4c95a2b';
    vi.mocked(makePictureAction).mockResolvedValueOnce({ kind: 'making', orderId });
    show();
    await press();
    cleanup();
    show();
    await wait();
    expect(askPictureAction).not.toHaveBeenCalled();
    expect(onPreview).not.toHaveBeenCalled();
    expect(onMade).not.toHaveBeenCalled();
  });

  it('says in plain words why there is none', async () => {
    vi.mocked(makePictureAction).mockResolvedValue({ kind: 'failed', problem: 'key_refused' });
    show();
    await press();
    expect(screen.getByText(MAKING_PROBLEMS.key_refused)).toBeTruthy();
    expect(tile()?.getAttribute('aria-busy')).toBe('false');
    expect(onMade).not.toHaveBeenCalled();
  });

  it('never substitutes a previous picture if the order response is lost', async () => {
    vi.mocked(makePictureAction).mockRejectedValueOnce(new Error('offline'));
    show();
    await press();
    await wait();
    expect(screen.getByText(C.missingOrder)).toBeTruthy();
    expect(askPictureAction).not.toHaveBeenCalled();
    expect(onMade).not.toHaveBeenCalled();
    expect(onPreview).not.toHaveBeenCalled();
  });

  it('keeps polling the same order when a status check is lost', async () => {
    show();
    await press();
    vi.mocked(askPictureAction).mockRejectedValueOnce(new Error('offline'));
    await wait();
    vi.mocked(askPictureAction).mockResolvedValue({ kind: 'made', coverVersion: 'v2' });
    await wait();
    expect(onMade).toHaveBeenCalledOnce();
  });

  it('is no longer waited for once another picture is chosen', async () => {
    show();
    await press();
    fireEvent.click(screen.getAllByRole('radio')[1] as HTMLElement);
    expect(onPhoto).toHaveBeenCalledOnce();
    await wait();
    expect(askPictureAction).not.toHaveBeenCalled();
    expect(tile()?.getAttribute('aria-busy')).toBe('false');
  });

  it('does not announce an unchanged cover after reopening a pending order', async () => {
    vi.mocked(askPictureAction).mockResolvedValueOnce({ kind: 'made', coverVersion: 'v1' });
    show({ ...READY, state: 'making' });
    await wait();
    expect(screen.getByText(C.noPreview)).toBeTruthy();
    expect(onMade).not.toHaveBeenCalled();
    expect(onPreview).not.toHaveBeenCalled();
  });

  it('distinguishes another pending order from a lost response', async () => {
    vi.mocked(makePictureAction).mockResolvedValueOnce({ kind: 'busy' });
    show();
    await press();
    expect(screen.getByText(C.busy)).toBeTruthy();
    expect(askPictureAction).not.toHaveBeenCalled();
  });

  it('goes on with one that is on its way when the page opens', async () => {
    show({ ...READY, state: 'making' });
    expect(tile()?.getAttribute('aria-busy')).toBe('true');
    await wait();
    expect(askPictureAction).toHaveBeenCalledOnce();
  });
});
