import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { type Api } from '../../http/route.js';
import { ownerOf } from '../../modules/ai-provider/settings.js';
import { secretBox } from '../../modules/secrets/secret-box.js';
import { registerPageDraft } from '../page-draft.js';

let testDb: OpenTestDb;
let company: string;
const box = secretBox(randomBytes(32));

beforeAll(async () => {
  testDb = await openTestDb();
  company = await seedOrganisation(testDb.db);
  const key = { organisationId: company, provider: 'openai', endpoint: null } as const;
  await testDb.db.insert(schema.aiProviderKeys).values({
    ...key,
    ...box.seal(randomBytes(16).toString('hex'), ownerOf(key)),
    lastFour: '0000',
    model: 'lesson-model',
    inUse: true,
  });
});
afterAll(() => testDb.close());

// Run the registered handlers in process. Only the provider response is simulated.
function routes(organisationId = company, noLearnerData?: true) {
  const send = vi.fn<typeof fetch>();
  const route = vi.fn<Api['route']>();
  registerPageDraft({ route, routes: [], tools: [] }, () => testDb.db, {
    status: 'ready',
    box,
    fetch: send,
    noLearnerData,
  });
  const run = async (method: 'get' | 'post') => {
    const spec = route.mock.calls.find(([entry]) => entry.method === method)![0];
    expect(spec).toMatchObject({ path: '/page-draft', access: 'courses.manage' });
    const body = spec.body?.parse({ topic: ' Clouds ' });
    const input = { principal: { organisationId }, body, log: vi.fn() };
    return spec.response.parse(await spec.handler(input as Parameters<typeof spec.handler>[0]));
  };
  return { send, check: () => run('get'), draft: () => run('post') };
}

describe('drafting a written lesson', () => {
  it('checks readiness without a provider call and returns only paragraphs', async () => {
    const { check, draft, send } = routes();
    expect(await check()).toEqual({ available: true });
    expect(send).not.toHaveBeenCalled();
    send.mockResolvedValueOnce(
      Response.json({
        status: 'completed',
        output: [
          { type: 'message', content: [{ type: 'output_text', text: 'First.\r\n\r\nSecond.' }] },
        ],
      }),
    );
    expect(await draft()).toEqual({ paragraphs: ['First.', 'Second.'] });
    expect(JSON.parse(String(send.mock.calls[0]![1]?.body))).toMatchObject({
      input: 'Clouds',
      model: 'lesson-model',
      store: false,
    });
    expect(await testDb.db.select().from(schema.lessonPages)).toEqual([]);
  });

  it('never borrows a key or sends text on a restricted server', async () => {
    for (const { check, draft, send } of [
      routes(await seedOrganisation(testDb.db)),
      routes(company, true),
    ]) {
      expect(await check()).toEqual({ available: false });
      await expect(draft()).rejects.toMatchObject({ code: 'conflict' });
      expect(send).not.toHaveBeenCalled();
    }
  });

  it('bounds attempts and gives no provider details on failure', async () => {
    const { draft, send } = routes();
    send.mockImplementation(async () => new Response('No answer', { status: 502 }));
    for (let i = 0; i < 10; i++) {
      await expect(draft()).rejects.toMatchObject({ code: 'provider_unavailable' });
    }
    await expect(draft()).rejects.toMatchObject({ code: 'too_many_requests' });
    expect(send).toHaveBeenCalledTimes(10);
  });
});
