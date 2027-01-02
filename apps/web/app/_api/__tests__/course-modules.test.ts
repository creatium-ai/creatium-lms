// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../test/courses';
import { theModules } from '../../../test/modules';
import { fetchModules, saveModules } from '../course-modules';

const SESSION = { token: 'abc.def', baseUrl: 'http://api.test' };
const answers = (status: number, body: unknown) => {
  const call = vi.fn<typeof fetch>(() => Promise.resolve(Response.json(body, { status })));
  vi.stubGlobal('fetch', call);
  return call;
};
const refusal = (code: string) => ({ error: { code, message: 'x', requestId: 'req-1' } });
afterEach(() => vi.unstubAllGlobals());

describe('the modules of a course', () => {
  it('keeps an item of a type this build does not know', async () => {
    const [first] = theModules().modules;
    const items = [{ ...first?.items[0], content: { kind: 'assessment', questions: 3 } }];
    answers(200, theModules({ modules: [{ ...first, items }] as never }));
    const result = await fetchModules(COURSE_ID, SESSION);
    expect(result.ok && result.data.modules[0]?.items[0]?.content).toEqual({ kind: 'other' });
  });

  it('are saved all at once, with the revision they started from', async () => {
    const call = answers(200, theModules({ revision: 5 }));
    const body = { revision: 4, modules: [] };
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    expect(await saveModules(COURSE_ID, body, SESSION)).toMatchObject({ ok: true });
    const [address, init] = call.mock.calls[0] ?? [];
    expect(String(address)).toBe(`http://api.test/courses/${COURSE_ID}/modules`);
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(String(init?.body))).toEqual(body);
    // A large course takes longer, and a save nobody waits for is made all the same.
    expect(timeout).toHaveBeenCalledExactlyOnceWith(30_000);
    timeout.mockRestore();
  });

  it.each([
    ['library_item_unavailable', 'libraryItemId', 'not_in_library'],
    ['item_changed', 'content.fileId', 'page_changed'],
  ])('says where the lesson is that is refused with %s', async (code, field, kind) => {
    const path = `modules.0.items.2.${field}`;
    const { error } = refusal(code);
    answers(409, { error: { ...error, details: [{ path, message: 'x' }] } });
    const result = await saveModules(COURSE_ID, { revision: 4, modules: [] }, SESSION);
    expect(result).toEqual({ ok: false, kind, path });
  });

  it('says where the lesson is that opens a tool while this server opens none', async () => {
    const path = 'modules.0.items.0.content.toolId';
    const { error } = refusal('lti_unavailable');
    answers(503, { error: { ...error, details: [{ path, message: 'x' }] } });
    const result = await saveModules(COURSE_ID, { revision: 4, modules: [] }, SESSION);
    expect(result).toEqual({ ok: false, kind: 'tools_off', path });
  });

  it('says that the course was published since, and not for another conflict', async () => {
    const refusedAt = async (path: string) => {
      const { error } = refusal('conflict');
      answers(409, { error: { ...error, details: [{ path, message: 'x' }] } });
      const body = { revision: 4, modules: [], wasPublished: false };
      return saveModules(COURSE_ID, body, SESSION);
    };
    expect(await refusedAt('wasPublished')).toEqual({ ok: false, kind: 'published_meanwhile' });
    expect(await refusedAt('modules')).toMatchObject({ ok: false, kind: 'conflict' });
  });

  it.each([
    ['modules_changed', 'modules_changed'],
    ['conflict', 'conflict'],
  ])('tells %s from the other refusals', async (code, kind) => {
    answers(409, refusal(code));
    const result = await saveModules(COURSE_ID, { revision: 4, modules: [] }, SESSION);
    expect(result).toMatchObject({ ok: false, kind });
  });
});
