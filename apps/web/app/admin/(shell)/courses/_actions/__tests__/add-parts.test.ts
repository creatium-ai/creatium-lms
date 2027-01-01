// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { itemId, moduleId, theModules } from '../../../../../../test/modules';
import { addPartsAction } from '../add-parts';

vi.mock('../../../../../_auth/session', () => ({
  getAccessToken: async () => 'test-token',
  isRenewalPending: async () => false,
  apiBaseUrl: () => 'http://api.test',
}));
vi.mock('../../../../../_lms/open-lms', () => ({ companyHeaders: async () => undefined }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const target = { courseId: COURSE_ID, moduleId: moduleId(2) };
const parts = {
  fromCourseId: '11111111-1111-4111-8111-111111111119',
  fromRevision: 2,
  moduleIds: [moduleId(7)],
  itemIds: [itemId(7)],
  revision: 4,
  wasPublished: false,
};

function replies(reply: () => Promise<Response>) {
  const send = vi.fn<typeof fetch>(reply);
  vi.stubGlobal('fetch', send);
  return send;
}

afterEach(() => vi.unstubAllGlobals());

it('sends what is chosen once, and answers the course as it is now', async () => {
  const send = replies(async () => Response.json(theModules({ revision: 5 })));
  expect(await addPartsAction(target, parts)).toMatchObject({
    kind: 'added',
    modules: { revision: 5 },
  });
  const [address, init] = send.mock.calls[0] ?? [];
  expect(String(address)).toBe(
    `http://api.test/courses/${COURSE_ID}/modules/${target.moduleId}/parts`,
  );
  expect(init?.method).toBe('POST');
  expect(JSON.parse(String(init?.body))).toEqual(parts);
  expect(send).toHaveBeenCalledTimes(1);
});

it('says what was refused, and where', async () => {
  const details = [{ path: 'body.fromRevision', message: 'private fixture message' }];
  const error = { code: 'conflict', message: 'private fixture message', details };
  replies(async () => Response.json({ error }, { status: 409 }));
  expect(await addPartsAction(target, parts)).toMatchObject({
    kind: 'refused',
    failure: { code: 'conflict', paths: ['body.fromRevision'] },
  });
});

it('does not know whether it was added when no clear answer comes', async () => {
  const send = replies(async () => {
    throw new TypeError('fetch failed');
  });
  expect(await addPartsAction(target, parts)).toEqual({ kind: 'uncertain' });
  expect(send).toHaveBeenCalledTimes(1);
  replies(async () => new Response('down', { status: 502 }));
  expect(await addPartsAction(target, parts)).toEqual({ kind: 'uncertain' });
});

it('sends nothing for a place without an id or with nothing chosen', async () => {
  const send = replies(async () => Response.json({}));
  const refused = { kind: 'refused', failure: { code: 'validation_failed' } };
  expect(await addPartsAction({ ...target, moduleId: 'new' }, parts)).toMatchObject(refused);
  const nothing = { ...parts, moduleIds: [], itemIds: [] };
  expect(await addPartsAction(target, nothing)).toMatchObject(refused);
  expect(send).not.toHaveBeenCalled();
});
