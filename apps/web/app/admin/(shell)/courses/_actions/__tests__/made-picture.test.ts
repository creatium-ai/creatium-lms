// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import { fetchCourse } from '../../../../../_api/courses';
import { fetchMadePicture, orderMadePicture } from '../../../../../_api/made-pictures';
import { madePicture } from '../made-picture';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/courses', () => ({ fetchCourse: vi.fn() }));
vi.mock('../../../../../_api/made-pictures', () => ({
  fetchMadePicture: vi.fn(),
  orderMadePicture: vi.fn(),
}));

const asked = (state: 'making' | 'made' | 'none') =>
  ({ ok: true, data: { available: true, state, problem: null } }) as const;

beforeEach(() => {
  vi.clearAllMocks();
});

it('orders a picture only when told to', async () => {
  vi.mocked(orderMadePicture).mockResolvedValue(asked('making'));
  expect(await madePicture(COURSE_ID, true)).toEqual({ kind: 'busy' });
  vi.mocked(fetchMadePicture).mockResolvedValue(asked('making'));
  expect(await madePicture(COURSE_ID, false)).toEqual({ kind: 'making' });
  expect(orderMadePicture).toHaveBeenCalledOnce();
});

it('gives the version of the picture that is there, and draws the pages again', async () => {
  vi.mocked(fetchMadePicture).mockResolvedValue(asked('made'));
  const data = { ...aCourse(), coverPhoto: null, coverVersion: 'v2' };
  vi.mocked(fetchCourse).mockResolvedValue({ ok: true, data });
  expect(await madePicture(COURSE_ID, false)).toEqual({ kind: 'made', coverVersion: 'v2' });
  expect(revalidatePath).toHaveBeenCalledWith('/admin/courses');
});

it('reads the requested preview without refreshing the published course', async () => {
  const orderId = 'e30fe78a-69f2-4bf0-93a5-55b2b4c95a2b';
  const preview = { contentType: 'image/webp', data: 'AQID' } as const;
  vi.mocked(orderMadePicture).mockResolvedValueOnce({
    ok: true,
    data: { ...asked('making').data, orderId },
  });
  expect(await madePicture(COURSE_ID, true)).toEqual({ kind: 'making', orderId });
  vi.mocked(fetchMadePicture).mockResolvedValueOnce({
    ok: true,
    data: { ...asked('made').data, preview },
  });
  expect(await madePicture(COURSE_ID, false, orderId)).toEqual({
    kind: 'preview',
    picture: preview,
  });
  expect(fetchMadePicture).toHaveBeenCalledWith(COURSE_ID, undefined, orderId);
  expect(fetchCourse).not.toHaveBeenCalled();
  expect(revalidatePath).not.toHaveBeenCalled();
});

it('passes on why there is none', async () => {
  const data = { available: true, state: 'failed', problem: 'limit_reached' } as const;
  vi.mocked(orderMadePicture).mockResolvedValue({ ok: true, data });
  expect(await madePicture(COURSE_ID, true)).toEqual({ kind: 'failed', problem: 'limit_reached' });
  expect(await madePicture('no-id', true)).toEqual({ kind: 'failed', problem: 'failed' });
});

it('takes a lost answer as still on its way, and a no as a no', async () => {
  vi.mocked(orderMadePicture).mockResolvedValueOnce({
    ok: false,
    kind: 'unavailable',
    reason: 'network',
  });
  expect(await madePicture(COURSE_ID, true)).toEqual({ kind: 'making' });
  vi.mocked(orderMadePicture).mockResolvedValueOnce({ ok: false, kind: 'forbidden' });
  expect(await madePicture(COURSE_ID, true)).toEqual({ kind: 'failed', problem: 'failed' });
});

it('keeps polling through a temporary server failure', async () => {
  vi.mocked(fetchMadePicture).mockResolvedValueOnce({ ok: false, kind: 'error', requestId: null });
  expect(await madePicture(COURSE_ID, false)).toEqual({ kind: 'making' });
  expect(orderMadePicture).not.toHaveBeenCalled();
});

it('never calls a completed order with no preview or saved cover a failure', async () => {
  vi.mocked(fetchMadePicture).mockResolvedValueOnce(asked('made'));
  vi.mocked(fetchCourse).mockResolvedValueOnce({
    ok: true,
    data: { ...aCourse(), coverVersion: null },
  });
  expect(await madePicture(COURSE_ID, false)).toEqual({ kind: 'noPreview' });
});
