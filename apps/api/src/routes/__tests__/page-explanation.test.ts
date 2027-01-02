import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { schema } from '@open-lms/db';
import {
  openTestDb,
  PAGE_ITEM,
  seedInModules,
  seedOrganisation,
  seedPage,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { PERSON, signedInAs, testApp } from '../../__tests__/test-app.js';
import { ownerOf, type AiProviders } from '../../modules/ai-provider/settings.js';
import { secretBox } from '../../modules/secrets/secret-box.js';
import { registerLearningRoutes } from '../learning.js';

const LESSON = 'Listen first, then answer the question behind the question. '.repeat(5);
const box = secretBox(randomBytes(32));
const send = vi.fn<typeof fetch>();
const READY: AiProviders = { status: 'ready', box, fetch: send };

let t: OpenTestDb;
let company: string;

async function saveKey(organisationId: string): Promise<void> {
  const key = { organisationId, provider: 'openai', endpoint: null } as const;
  await t.db.insert(schema.aiProviderKeys).values({
    ...{ ...key, ...box.seal(randomBytes(16).toString('hex'), ownerOf(key)) },
    ...{ lastFour: '0000', model: 'lesson-model', inUse: true },
  });
}

const turnOn = (id: string, lessonExplanations = true) =>
  t.db
    .update(schema.organisations)
    .set({ lessonExplanations })
    .where(eq(schema.organisations.id, id));

beforeAll(async () => {
  t = await openTestDb();
  company = await seedOrganisation(t.db);
  await saveKey(company);
  await turnOn(company);
});
afterAll(() => t.close());
beforeEach(() => {
  const content = [{ type: 'output_text', text: 'It is about listening.\n\nAsk first.' }];
  const output = [{ type: 'message', content }];
  send.mockReset().mockImplementation(async () => Response.json({ status: 'completed', output }));
});

/** Somebody with a written lesson, and one process of the API. */
async function reader({ ai = READY, text = LESSON, org = company } = {}) {
  const { pageId } = await seedPage(t.db, org, text);
  const who = await seedInModules(t.db, org, [{ ...PAGE_ITEM, pageId }, {}]);
  const at = `/me/courses/${who.courseId}/items/${who.items[0]}`;
  const as = (id: string, organisationId = org) => {
    const register = (api: Parameters<Parameters<typeof testApp>[0]>[0]) =>
      registerLearningRoutes(
        api,
        () => t.db,
        () => {
          throw new Error('no tools in this test');
        },
        undefined,
        ai,
      );
    const principal = { ...PERSON, id, organisationId, roles: [], permissions: [] };
    return request(testApp(register, signedInAs(principal)).app);
  };
  const api = as(who.userId);
  return {
    ...{ who, as, at },
    launch: async () => (await api.post(`${at}/launch`).expect(200)).body as object,
    explain: () => api.post(`${at}/explanation`),
  };
}

describe('a written lesson in short', () => {
  it('is offered when the lesson opens, and asks the provider only on a press', async () => {
    const { launch, explain, who } = await reader();
    expect(await launch()).toMatchObject({ canExplain: true });
    expect(send).not.toHaveBeenCalled();
    const { body } = await explain().expect(200);
    expect(body).toEqual({ paragraphs: ['It is about listening.', 'Ask first.'] });
    const sent = String(send.mock.calls[0][1]?.body);
    expect(sent).toContain('the question behind the question');
    // Nothing about who asks.
    expect(sent).not.toContain(who.userId);
    expect(sent).not.toContain(PERSON.email);
  });

  it('is never for somebody who cannot open the lesson', async () => {
    const { at, as, who, explain } = await reader();
    const other = await reader();
    await as(other.who.userId).post(`${at}/explanation`).expect(404);
    const elsewhere = await seedOrganisation(t.db);
    await as(who.userId, elsewhere).post(`${at}/explanation`).expect(404);
    const gone = { endsAt: new Date(Date.now() - 1000) };
    await t.db
      .update(schema.enrolments)
      .set(gone)
      .where(eq(schema.enrolments.courseId, who.courseId));
    await explain().expect(404);
    expect(send).not.toHaveBeenCalled();
  });

  it('waits for the day the lesson opens', async () => {
    const { who, explain } = await reader();
    const { courseItems } = schema;
    const opens = (opensAt: Date) =>
      t.db.update(courseItems).set({ opensAt }).where(eq(courseItems.id, who.items[0]));
    await opens(new Date(Date.now() + 86_400_000));
    await explain().expect(404);
    expect(send).not.toHaveBeenCalled();
    await opens(new Date(Date.now() - 1000));
    await explain().expect(200);
  });

  it('is not offered, and sends nothing, where no AI may be asked or no key is saved', async () => {
    const keyless = await seedOrganisation(t.db);
    await turnOn(keyless);
    const cases = [
      await reader({ ai: { ...READY, noLearnerData: true } }),
      await reader({ ai: { status: 'no_install_key' } }),
      await reader({ org: keyless }),
    ];
    for (const { launch, explain } of cases) {
      expect(await launch()).not.toHaveProperty('canExplain');
      await explain().expect(409);
    }
    expect(send).not.toHaveBeenCalled();
  });

  it('stays off, and sends nothing, until an admin turns it on', async () => {
    const org = await seedOrganisation(t.db);
    await saveKey(org);
    const { launch, explain } = await reader({ org });
    expect(await launch()).not.toHaveProperty('canExplain');
    await explain().expect(409);
    await turnOn(org);
    expect(await launch()).toMatchObject({ canExplain: true });
    await explain().expect(200);
    await turnOn(org, false);
    await explain().expect(409);
    expect(send).toHaveBeenCalledOnce();
  });

  it('is not offered for a lesson of a line or two', async () => {
    const { launch, explain } = await reader({ text: 'Listen first.' });
    expect(await launch()).not.toHaveProperty('canExplain');
    await explain().expect(409);
    expect(send).not.toHaveBeenCalled();
  });

  it('stops after so many for one person, and tells nothing of the provider', async () => {
    const { explain } = await reader();
    send.mockImplementation(async () => new Response('secret words', { status: 502 }));
    for (let times = 0; times < 10; times += 1) {
      const { body, text } = await explain();
      expect(body.error.code).toBe('provider_unavailable');
      expect(text).not.toContain('secret words');
    }
    expect((await explain().expect(429)).headers['retry-after']).toBeDefined();
    expect(send).toHaveBeenCalledTimes(10);
  });
});
