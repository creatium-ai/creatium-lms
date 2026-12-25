import { beforeEach, expect, it, vi } from 'vitest';
import type { ApiFailure } from '../../../_api/call';
import { postNewLms, readMyLms } from '../../../_api/my-lms';
import { createLmsAction } from '../actions';

vi.mock('../../../_api/my-lms', () => ({ postNewLms: vi.fn(), readMyLms: vi.fn() }));

const PINE = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const BODY = { name: 'Pine School', slug: 'pine-school' };
const failed = (code: ApiFailure['code'], paths?: string[]) => ({
  ok: false as const,
  failure: { code, paths, status: 0, requestId: null },
});
const LOST = failed('unreachable');
const TAKEN = failed('conflict', ['body.slug']);

function mineAre(...slugs: string[]): void {
  const shared = { name: 'Pine', logo: null, roles: ['admin'], unitRoles: [], open: false };
  const items = slugs.map((slug) => ({ ...shared, id: PINE, slug }));
  vi.mocked(readMyLms).mockResolvedValue({ ok: true, data: { items, canCreate: true } });
}

beforeEach(() => {
  vi.resetAllMocks();
  mineAre();
});

it('makes one without looking at the others when all is well', async () => {
  vi.mocked(postNewLms).mockResolvedValue({ ok: true, data: { id: PINE } });
  expect(await createLmsAction(BODY)).toEqual({ ok: true, id: PINE });
  expect(readMyLms).not.toHaveBeenCalled();
});

it('finds the LMS that was made although the answer was lost', async () => {
  vi.mocked(postNewLms).mockResolvedValue(LOST);
  mineAre('pine-school');
  expect(await createLmsAction(BODY)).toEqual({ ok: true, id: PINE });
});

it('looks for the earlier one before it makes another, also under a new address', async () => {
  mineAre('pine-school');
  const next = { name: 'Pine School', slug: 'pine-school-2' };
  expect(await createLmsAction(next, ['pine-school'])).toEqual({ ok: true, id: PINE });
  expect(postNewLms).not.toHaveBeenCalled();
});

it('looks at every earlier address, not only the last one', async () => {
  mineAre('pine-school');
  const next = { name: 'Pine School', slug: 'pine-three' };
  const tried = ['pine-school', 'pine-two'];
  expect(await createLmsAction(next, tried)).toEqual({ ok: true, id: PINE });
  expect(postNewLms).not.toHaveBeenCalled();
});

it('makes it when the earlier press made none', async () => {
  vi.mocked(postNewLms).mockResolvedValue({ ok: true, data: { id: PINE } });
  expect(await createLmsAction(BODY, ['pine-school'])).toEqual({ ok: true, id: PINE });
  expect(postNewLms).toHaveBeenCalledExactlyOnceWith(BODY);
});

it('makes nothing while it cannot tell whether the earlier one is there', async () => {
  vi.mocked(readMyLms).mockResolvedValue(LOST);
  expect(await createLmsAction(BODY, ['pine-school'])).toEqual({ ok: false, why: 'unknown' });
  expect(postNewLms).not.toHaveBeenCalled();
});

it.each([
  ['yours', ['oak-school', 'pine-school']],
  ['taken', ['oak-school']],
])('says that a taken address is %s when their own are %j', async (why, slugs) => {
  vi.mocked(postNewLms).mockResolvedValue(TAKEN);
  mineAre(...slugs);
  expect(await createLmsAction(BODY)).toEqual({ ok: false, why });
});

it('says only that an address is taken when their own cannot be read', async () => {
  vi.mocked(postNewLms).mockResolvedValue(TAKEN);
  vi.mocked(readMyLms).mockResolvedValue(LOST);
  expect(await createLmsAction(BODY)).toEqual({ ok: false, why: 'taken' });
});

it.each([
  ['admin', 'reserved'],
  ['sign-in', 'reserved'],
  ['ab', 'slug'],
  ['Pine School', 'slug'],
])('sends nothing for the address %s and says why: %s', async (slug, why) => {
  expect(await createLmsAction({ ...BODY, slug })).toEqual({ ok: false, why });
  expect(postNewLms).not.toHaveBeenCalled();
});
