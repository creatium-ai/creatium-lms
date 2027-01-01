// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { moduleId, theModules } from '../../../../../../test/modules';
import { attachLibraryPackageAction } from '../attach-library-package';

vi.mock('../../../../../_auth/session', () => ({
  getAccessToken: async () => 'test-token',
  isRenewalPending: async () => false,
  apiBaseUrl: () => 'http://api.test',
}));
vi.mock('../../../../../_lms/open-lms', () => ({ companyHeaders: async () => undefined }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const target = { courseId: COURSE_ID, moduleId: moduleId(2) };
const selection = { libraryItemId: moduleId(7), revision: 4, wasPublished: false };

function replies(...responses: (() => Promise<Response>)[]) {
  const send = vi.fn<typeof fetch>();
  responses.forEach((reply) => send.mockImplementationOnce(reply));
  vi.stubGlobal('fetch', send);
  return send;
}

afterEach(() => vi.unstubAllGlobals());

it('attaches one selected package against the reviewed revision and keeps newer lesson types', async () => {
  const stored = theModules({ revision: 5 });
  const [first] = stored.modules;
  const modules = [{ ...first, items: [{ ...first?.items[0], content: { kind: 'new_kind' } }] }];
  const send = replies(async () => Response.json({ ...stored, modules }));
  const result = await attachLibraryPackageAction(target, selection);
  expect(result).toMatchObject({
    kind: 'attached',
    modules: { revision: 5, modules: [{ items: [{ content: { kind: 'other' } }] }] },
  });
  expect(send).toHaveBeenCalledTimes(1);
  const [address, init] = send.mock.calls[0] ?? [];
  expect(String(address)).toBe(
    `http://api.test/courses/${COURSE_ID}/modules/${target.moduleId}/library-package`,
  );
  expect(init?.method).toBe('POST');
  expect(JSON.parse(String(init?.body))).toEqual(selection);
});

it.each([
  [409, 'modules_changed', undefined],
  [409, 'conflict', 'wasPublished'],
  [409, 'module_full', undefined],
  [409, 'course_full', undefined],
  [422, 'package_refused', undefined],
  [404, 'not_found', undefined],
  [503, 'content_unavailable', undefined],
] as const)('reports %s %s without a replay or read', async (status, code, path) => {
  const details = path ? [{ path, message: 'private fixture message' }] : undefined;
  const send = replies(async () =>
    Response.json({ error: { code, message: 'private fixture message', details } }, { status }),
  );
  expect(await attachLibraryPackageAction(target, selection)).toMatchObject({
    kind: 'refused',
    failure: { code, status, ...(path ? { paths: [path] } : {}) },
  });
  expect(send).toHaveBeenCalledTimes(1);
});

it('rejects invalid targets and a generic module list without writing', async () => {
  const send = replies();
  expect(await attachLibraryPackageAction({ ...target, moduleId: 'pending' }, selection)).toEqual({
    kind: 'invalid',
  });
  expect(await attachLibraryPackageAction(target, { ...selection, modules: [] })).toEqual({
    kind: 'invalid',
  });
  expect(send).not.toHaveBeenCalled();
});

it.each([
  [500, 'internal'],
  [503, 'database_unavailable'],
])('looks at the modules after %s %s, which can follow a save', async (status, code) => {
  const stored = theModules({ revision: 5 });
  const send = replies(
    async () => Response.json({ error: { code, message: 'x' } }, { status }),
    async () => Response.json(stored),
  );
  expect(await attachLibraryPackageAction(target, selection)).toMatchObject({
    kind: 'uncertain',
    modules: { revision: 5 },
  });
  expect(send).toHaveBeenCalledTimes(2);
});

it('reads the current modules once after a lost reply and never replays the action', async () => {
  const stored = theModules({ revision: 5 });
  const send = replies(
    async () => {
      throw new TypeError('connection lost');
    },
    async () => Response.json(stored),
  );
  expect(await attachLibraryPackageAction(target, selection)).toEqual({
    kind: 'uncertain',
    modules: stored,
  });
  expect(send.mock.calls.map(([, init]) => init?.method)).toEqual(['POST', 'GET']);
  expect(String(send.mock.calls[1]?.[0])).toBe(`http://api.test/courses/${COURSE_ID}/modules`);
});

it('reports uncertainty after a malformed success and unavailable readback', async () => {
  const send = replies(
    async () => Response.json({ invalid: true }),
    async () => {
      throw new TypeError('offline');
    },
  );
  expect(await attachLibraryPackageAction(target, selection)).toEqual({
    kind: 'uncertain',
    modules: null,
  });
  expect(send.mock.calls.map(([, init]) => init?.method)).toEqual(['POST', 'GET']);
});
