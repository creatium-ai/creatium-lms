import { randomBytes } from 'node:crypto';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  startIdentityProvider,
  type FakeIdentityProvider,
} from '../../__tests__/identity-provider.js';
import { giveRoleRow, seedSignedIn } from '../../__tests__/people.js';
import { startCreatiumCourses, workOnCreatiumCourses } from '../../modules/creatium/course-work.js';
import { creatiumOwner, NO_CREATIUM, type Creatium } from '../../modules/creatium/settings.js';
import { secretBox } from '../../modules/secrets/secret-box.js';
import { manifest2004 } from '../../scorm/package/__tests__/packages.js';
import { buildZip } from '../../scorm/package/__tests__/zip-builder.js';
import { memoryStore } from '../../storage/memory-store.js';
import { assistantApp, RESOURCE } from './assistant-app.js';
import { rpc } from './mcp-client.js';

const KEY = 'sk_live_made-up-0001';
const ASKED = { title: 'Ladders', topic: 'Ladder safety', themeId: 't1', sourceText: 'Our rules' };
const PACKAGE = buildZip([
  { name: 'imsmanifest.xml', data: manifest2004() },
  { name: 'index.html', data: '<html></html>' },
]);
const { creatiumCourses, courses, auditEvents } = schema;

let t: OpenTestDb;
let idp: FakeIdentityProvider;
beforeAll(async () => {
  t = await openTestDb();
  idp = await startIdentityProvider();
});
afterAll(async () => {
  await idp.close();
  await t.close();
});
beforeEach(() => t.db.delete(creatiumCourses));

type Answer = () => Response | Promise<Response>;
const data = (value: unknown, status = 200): Answer => {
  return () => Response.json({ ok: true, data: value }, { status });
};
const refused = (status: number): Answer => {
  const code = status === 404 ? 'not_found' : 'refused';
  return () => Response.json({ ok: false, error: { code, message: 'no' } }, { status });
};
/** What the gateway in front of Creatium answers while Creatium is being deployed. */
const gateway404: Answer = () => new Response('<html>Not Found</html>', { status: 404 });

/** Creatium as a list of answers a test can change, and everything it was sent. */
function fakeCreatium() {
  const answers: Record<string, Answer> = {
    '/lessons': data({ jobId: 'job_1' }, 202),
    '/lessons/lesson-1/remix': data({ jobId: 'job_2' }, 202),
    '/jobs/job_2': data({ status: 'succeeded', result: { lessonId: 'lesson-2' } }),
    '/delivery/scorm/lesson/lesson-2': () => new Response(new Uint8Array(PACKAGE)),
    '/jobs/job_1': data({ status: 'succeeded', result: { lessonId: 'lesson-1' } }),
    '/delivery/scorm/lesson/lesson-1': () => new Response(new Uint8Array(PACKAGE)),
    '/lessons/estimate': data({ estimate: 125.2, balance: 2000, fits: true }),
    '/assets/slide-templates': data({ templates: [{ id: 7, name: 'Plain', secret: 'x' }] }),
    '/assets/lesson-presenters': data({ presenters: [{ id: 'p1', name: 'Ada' }] }),
  };
  const send = vi.fn<typeof fetch>(async (url) => {
    const path = String(url).replace(NO_CREATIUM.address, '').split('?')[0];
    return answers[path]();
  });
  const sent = (path: string) =>
    send.mock.calls.filter(([url]) => String(url).startsWith(`${NO_CREATIUM.address}${path}`));
  return { answers, send, sent };
}

async function world({ role = 'admin', writes = true, connected = true, playable = true } = {}) {
  const org = await seedOrganisation(t.db);
  const sub = crypto.randomUUID();
  const id = await seedSignedIn(t, org, { externalId: sub });
  await giveRoleRow(t, org, id, role);
  const on = { enabled: true, chatgpt: true, claude: true, write: true, version: 1 };
  await t.db.insert(schema.mcpSettings).values({ organisationId: org, ...on });
  const box = secretBox(randomBytes(32));
  if (connected) {
    const sealed = box.seal(KEY, creatiumOwner(org));
    await t.db
      .insert(schema.creatiumKeys)
      .values({ organisationId: org, ...sealed, lastFour: '0001' });
  }
  const { answers, send, sent } = fakeCreatium();
  const creatium: Creatium = { ...NO_CREATIUM, status: 'ready', box, fetch: send };
  const store = memoryStore();
  const settings = {
    origin: 'https://content.example.test',
    webOrigin: 'https://learn.example.test',
    maxStateBytes: 20_000,
  };
  const scorm = playable ? { store, settings } : undefined;
  const app = assistantApp(t.db, idp, { writes, creatium, scorm });
  const scope = 'mcp:read mcp:write';
  const token = await idp.token({ sub, aud: RESOURCE, azp: 'lms-claude', scope });
  const use = async (name: string, args: object = {}) => {
    const { body } = await rpc(app, token, 'tools/call', { name, arguments: args });
    const { isError = false, content } = body.result;
    return { isError, text: content[0].text as string };
  };
  const tools = async (): Promise<string[]> => {
    const { body } = await rpc(app, token, 'tools/list');
    return body.result.tools.map((tool: { name: string }) => tool.name);
  };
  /** The tools that say they reach another service, which an assistant may ask about first. */
  const reachingOut = async (): Promise<string[]> => {
    const { body } = await rpc(app, token, 'tools/list');
    const listed = body.result.tools as { name: string; annotations: { openWorldHint: boolean } }[];
    return listed.filter((tool) => tool.annotations.openWorldHint).map((tool) => tool.name);
  };
  const log = vi.fn();
  /** What the server does by itself, once everything waiting is due. */
  const work = async (assistantsWrite = writes) => {
    await t.db.update(creatiumCourses).set({ nextLookAt: sql`now() - interval '1 second'` });
    await workOnCreatiumCourses(t.db, { creatium, store, log, assistantsWrite });
  };
  /** The server as it runs, which looks for courses that are due by itself. */
  const start = () =>
    startCreatiumCourses(t.db, { creatium, store, log, assistantsWrite: writes }, 10);
  const age = (hours: number) =>
    t.db.update(creatiumCourses).set({ createdAt: new Date(Date.now() - hours * 3_600_000) });
  const drafts = () =>
    t.db
      .select()
      .from(courses)
      .where(and(eq(courses.organisationId, org), isNull(courses.deletedAt)));
  const rows = () =>
    t.db.select().from(creatiumCourses).where(eq(creatiumCourses.organisationId, org));
  const status = async () => JSON.parse((await use('list_creatium_courses')).text).items[0];
  return {
    org,
    id,
    store,
    answers,
    sent,
    send,
    use,
    tools,
    reachingOut,
    log,
    work,
    start,
    age,
    drafts,
    rows,
    status,
  };
}

describe('asking for a course', () => {
  it('sends it once, and brings the finished lesson in as an unpublished draft', async () => {
    const { org, id, sent, use, work, drafts, rows, status } = await world();
    const asked = await use('create_creatium_course', ASKED);
    expect(asked.isError).toBe(false);
    expect(JSON.parse(asked.text)).toMatchObject({ status: 'making', courseId: null });
    expect(await drafts()).toEqual([]);
    const [[, request]] = sent('/lessons');
    const [row] = await rows();
    expect(request?.headers).toMatchObject({ 'x-api-key': KEY, 'idempotency-key': row.id });
    expect(JSON.parse(String(request?.body))).toEqual({
      topic: 'Ladder safety',
      name: 'Ladders',
      themeId: 't1',
      slideCount: 10,
      sourceText: 'Our rules',
      generateNarrationAudio: true,
      generateVideo: true,
      publish: true,
      accessType: 'anyone',
    });
    expect(row.request).toBeNull();

    await work();
    const [draft] = await drafts();
    expect(draft).toMatchObject({ title: 'Ladders', kind: 'scorm', published: false });
    expect(await status()).toMatchObject({ status: 'ready', courseId: draft.id });
    const [kept] = await t.db
      .select()
      .from(schema.scormPackages)
      .where(eq(schema.scormPackages.courseId, draft.id));
    expect(kept.mayRecord).toBe(true);
    const audit = await t.db.select().from(auditEvents).where(eq(auditEvents.organisationId, org));
    expect(audit.map(({ action }) => action)).toEqual(
      expect.arrayContaining(['creatium.course_asked', 'course.created']),
    );
    expect(audit.every(({ actorId, via }) => actorId === id && via === 'claude')).toBe(true);
    await work();
    expect(await drafts()).toHaveLength(1);
    expect(sent('/lessons')).toHaveLength(1);
  });

  it('is one course when the chat asks for the same twice', async () => {
    const { use, sent, rows } = await world();
    await use('create_creatium_course', ASKED);
    expect((await use('create_creatium_course', ASKED)).isError).toBe(false);
    expect(await rows()).toHaveLength(1);
    expect(sent('/lessons')).toHaveLength(1);
  });

  it('takes the newest description while the course is being made', async () => {
    const { use, sent, work, drafts } = await world();
    await use('create_creatium_course', { ...ASKED, description: 'Old words' });
    await use('create_creatium_course', { ...ASKED, description: 'New words' });
    // Not saying it again is no wish to take it away.
    await use('create_creatium_course', ASKED);
    await work();
    expect(sent('/lessons')).toHaveLength(1);
    expect(await drafts()).toMatchObject([{ title: 'Ladders', description: 'New words' }]);
  });

  it('stops at three at once for one organization', async () => {
    const { use, sent } = await world();
    for (const title of ['A', 'B', 'C']) {
      expect((await use('create_creatium_course', { ...ASKED, title })).isError).toBe(false);
    }
    expect((await use('create_creatium_course', { ...ASKED, title: 'D' })).isError).toBe(true);
    expect(sent('/lessons')).toHaveLength(3);
  });

  it.each([
    [401, 'key_refused', /refused the saved key/],
    [402, 'out_of_tokens', /too few Creatium tokens/],
    [403, 'no_access', /may not make lessons/],
    [400, 'not_accepted', /did not accept/],
  ])('says so at once when Creatium answers %i', async (code, problem, words) => {
    const { answers, use, rows, status } = await world();
    answers['/lessons'] = refused(code);
    const asked = await use('create_creatium_course', ASKED);
    expect(asked).toMatchObject({ isError: true, text: expect.stringMatching(words) });
    expect(await rows()).toMatchObject([{ status: 'failed', problem, request: null }]);
    expect((await status()).message).toMatch(words);
  });

  it.each([429, 503])('sends the same request again after a %i', async (code) => {
    const { answers, use, sent, work, rows } = await world();
    const taken = answers['/lessons'];
    answers['/lessons'] = refused(code);
    expect((await use('create_creatium_course', ASKED)).isError).toBe(false);
    answers['/lessons'] = taken;
    await work();
    const [first, second] = sent('/lessons').map(([, init]) => init);
    expect(second?.body).toBe(first?.body);
    expect(second?.headers).toEqual(first?.headers);
    expect(await rows()).toMatchObject([{ status: 'making', jobId: 'job_1' }]);
  });

  it.each([401, 402, 403, 404, 409])(
    'does not take a %i for the end of a course Creatium may be making',
    async (code) => {
      const { answers, use, work, rows } = await world();
      const taken = answers['/lessons'];
      answers['/lessons'] = refused(503);
      await use('create_creatium_course', ASKED);
      answers['/lessons'] = refused(code);
      await work();
      expect(await rows()).toMatchObject([{ status: 'making', jobId: null }]);
      answers['/lessons'] = taken;
      await work();
      expect(await rows()).toMatchObject([{ status: 'making', jobId: 'job_1' }]);
    },
  );

  it('is not sent again with another key, which would pay for it once more', async () => {
    const { org, answers, use, sent, work, rows } = await world();
    answers['/lessons'] = refused(503);
    await use('create_creatium_course', ASKED);
    await t.db
      .update(schema.creatiumKeys)
      .set({ changedAt: new Date(Date.now() + 1000) })
      .where(eq(schema.creatiumKeys.organisationId, org));
    await work();
    expect(sent('/lessons')).toHaveLength(1);
    expect(await rows()).toMatchObject([{ status: 'failed', problem: 'lost' }]);
  });

  it.each([
    // The clock of the server that saved it may be behind.
    ['saved with an earlier time', new Date(Date.now() - 60_000)],
    ['saved while the first request was on its way', new Date()],
  ])('is not sent again with a key %s', async (_what, changedAt) => {
    const { org, answers, use, sent, work, rows } = await world();
    const mine = eq(schema.creatiumKeys.organisationId, org);
    let replaced: Promise<unknown> = Promise.resolve();
    answers['/lessons'] = () => {
      replaced = t.db.update(schema.creatiumKeys).set({ changedAt }).where(mine).execute();
      return refused(503)();
    };
    await use('create_creatium_course', ASKED);
    await replaced;
    await work();
    expect(sent('/lessons')).toHaveLength(1);
    expect(await rows()).toMatchObject([{ status: 'failed', problem: 'lost' }]);
  });

  it('says to look in Creatium first when the key was removed before any answer came', async () => {
    const { org, answers, use, sent, work, age, rows, status } = await world();
    answers['/lessons'] = refused(503);
    await use('create_creatium_course', ASKED);
    await t.db.delete(schema.creatiumKeys).where(eq(schema.creatiumKeys.organisationId, org));
    await work();
    expect(await rows()).toMatchObject([{ status: 'making' }]);
    await age(1.1);
    await work();
    expect(sent('/lessons')).toHaveLength(1);
    expect((await status()).message).toContain('Look for the lesson in Creatium first');
  });

  type World = Awaited<ReturnType<typeof world>>;
  const assistants = (values: Partial<typeof schema.mcpSettings.$inferInsert>) => (w: World) =>
    t.db.update(schema.mcpSettings).set(values).where(eq(schema.mcpSettings.organisationId, w.org));
  it.each<[string, (w: World) => Promise<unknown>]>([
    ['turned off changes by assistants', assistants({ write: false })],
    ['turned off assistants', assistants({ enabled: false })],
    ['turned off the assistant they asked', assistants({ claude: false })],
    ['turned off the course tools', assistants({ groupsOff: ['courses'] })],
    [
      'took away the role of who asked',
      ({ id }) =>
        t.db.delete(schema.roleAssignments).where(eq(schema.roleAssignments.userId, id)).execute(),
    ],
    [
      'deactivated who asked',
      ({ id }) =>
        t.db
          .update(schema.users)
          .set({ status: 'deactivated', deactivatedAt: new Date() })
          .where(eq(schema.users.id, id))
          .execute(),
    ],
  ])('is not sent again once the company %s', async (_what, change) => {
    const made = await world();
    const { answers, use, sent, work, rows } = made;
    answers['/lessons'] = refused(503);
    await use('create_creatium_course', ASKED);
    await change(made);
    await work();
    expect(sent('/lessons')).toHaveLength(1);
    expect(await rows()).toMatchObject([
      { status: 'failed', problem: 'not_allowed', request: null },
    ]);
  });

  it('is not sent again once the server lets no assistant make changes', async () => {
    const { answers, use, sent, work, rows } = await world();
    answers['/lessons'] = refused(503);
    await use('create_creatium_course', ASKED);
    await work(false);
    expect(sent('/lessons')).toHaveLength(1);
    expect(await rows()).toMatchObject([
      { status: 'failed', problem: 'not_allowed', request: null },
    ]);
  });

  it('is brought in when Creatium has it, whatever assistants may do since', async () => {
    const made = await world();
    await made.use('create_creatium_course', ASKED);
    await assistants({ write: false })(made);
    await made.work(false);
    expect(await made.rows()).toMatchObject([{ status: 'ready' }]);
  });

  it('is not sent again once Creatium may have forgotten it', async () => {
    const { answers, use, sent, work, age, rows } = await world();
    answers['/lessons'] = refused(503);
    await use('create_creatium_course', ASKED);
    await age(1.1);
    await work();
    expect(sent('/lessons')).toHaveLength(1);
    expect(await rows()).toMatchObject([{ status: 'failed', problem: 'timed_out' }]);
  });

  it.each([
    ['no key is saved', { connected: false }],
    ['the server cannot play packages', { playable: false }],
  ])('sends nothing when %s', async (_when, given) => {
    const { use, send, rows } = await world(given);
    expect((await use('create_creatium_course', ASKED)).isError).toBe(true);
    expect(send).not.toHaveBeenCalled();
    expect(await rows()).toEqual([]);
  });
});

describe('a remix that Creatium could not do', () => {
  const failedWith = (error?: unknown) => data({ status: 'failed', error });
  it.each<[string, Answer, string, RegExp]>([
    [
      'says why',
      failedWith({ code: 'remix_not_applied', message: 'Not possible', status: 422 }),
      'remix_not_applied',
      /asking for the same again will not help.*unchanged copy/,
    ],
    ['gives another reason', failedWith({ code: 'interrupted' }), 'not_made', /could not finish/],
    ['gives no reason', failedWith(), 'not_made', /could not finish/],
    ['gives one of another shape', failedWith('no'), 'not_made', /could not finish/],
  ])('is told in words that help when it %s', async (_when, answer, problem, words) => {
    const { answers, use, work, rows, status, drafts } = await world();
    await use('create_creatium_course', ASKED);
    await work();
    const { courseId } = await status();
    answers['/jobs/job_2'] = answer;
    const changes = 'Add a quiz at the end';
    await use('remix_creatium_course', { courseId, title: 'Ladders 2', changes });
    await work();
    const remix = (await rows()).find(({ title }) => title === 'Ladders 2');
    expect(remix).toMatchObject({ status: 'failed', problem, courseId: null });
    expect((await status()).message).toMatch(words);
    expect(await drafts()).toHaveLength(1);
  });
});

describe('a 404 from the gateway and not from Creatium', () => {
  it.each([
    ['the request is sent', '/lessons', null],
    ['the course is followed', '/jobs/job_1', 'job_1'],
    ['the lesson is fetched', '/delivery/scorm/lesson/lesson-1', 'job_1'],
  ])('does not end a course when %s', async (_when, path, jobId) => {
    const { answers, use, work, rows, drafts } = await world();
    const usual = answers[path];
    answers[path] = gateway404;
    expect((await use('create_creatium_course', ASKED)).isError).toBe(false);
    if (jobId) {
      await work();
    }
    expect(await rows()).toMatchObject([{ status: 'making', jobId, problem: null }]);
    answers[path] = usual;
    await work();
    await work();
    expect(await rows()).toMatchObject([{ status: 'ready' }]);
    expect(await drafts()).toHaveLength(1);
  });

  it('ends it when Creatium itself says that the lesson is gone', async () => {
    const { answers, use, work, rows } = await world();
    answers['/delivery/scorm/lesson/lesson-1'] = refused(404);
    await use('create_creatium_course', ASKED);
    await work();
    expect(await rows()).toMatchObject([{ status: 'failed', problem: 'not_made' }]);
  });
});

describe('following a course', () => {
  it.each<[string, string, string, Answer]>([
    ['Creatium could not make it', 'not_made', '/jobs/job_1', data({ status: 'failed' })],
    ['Creatium no longer knows it', 'lost', '/jobs/job_1', refused(404)],
    [
      'the package is damaged',
      'package_refused',
      '/delivery/scorm/lesson/lesson-1',
      () => new Response('not a zip'),
    ],
  ])('fails, and leaves no empty course, when %s', async (_when, problem, path, answer) => {
    const { answers, use, work, rows, drafts } = await world();
    answers[path] = answer;
    await use('create_creatium_course', ASKED);
    await work();
    expect(await rows()).toMatchObject([{ status: 'failed', problem, courseId: null }]);
    expect(await drafts()).toEqual([]);
  });

  it.each([401, 402, 403])(
    'waits for a key that works when it is refused with a %i',
    async (code) => {
      const { answers, use, work, rows } = await world();
      const done = answers['/jobs/job_1'];
      answers['/jobs/job_1'] = refused(code);
      await use('create_creatium_course', ASKED);
      await work();
      expect(await rows()).toMatchObject([{ status: 'making', jobId: 'job_1' }]);
      answers['/jobs/job_1'] = done;
      await work();
      expect(await rows()).toMatchObject([{ status: 'ready' }]);
    },
  );

  it('waits when the key is removed, and goes on when it is back', async () => {
    const { org, use, work, rows } = await world();
    await use('create_creatium_course', ASKED);
    const mine = eq(schema.creatiumKeys.organisationId, org);
    const [key] = await t.db.delete(schema.creatiumKeys).where(mine).returning();
    await work();
    expect(await rows()).toMatchObject([{ status: 'making' }]);
    await t.db.insert(schema.creatiumKeys).values(key);
    await work();
    expect(await rows()).toMatchObject([{ status: 'ready' }]);
  });

  it('waits while Creatium is at work, and gives up after eleven hours', async () => {
    const { answers, use, work, age, rows } = await world();
    answers['/jobs/job_1'] = data({ status: 'running' });
    await use('create_creatium_course', ASKED);
    await work();
    expect(await rows()).toMatchObject([{ status: 'making', claim: null }]);
    await age(11.1);
    await work();
    expect(await rows()).toMatchObject([{ status: 'failed', problem: 'timed_out' }]);
  });

  it('fetches the lesson again when the download breaks off', async () => {
    const { answers, use, work, rows, drafts } = await world();
    const path = '/delivery/scorm/lesson/lesson-1';
    const whole = answers[path];
    answers[path] = () => {
      const body = new ReadableStream({
        pull(controller) {
          controller.error(new Error('broken off'));
        },
      });
      return new Response(body);
    };
    await use('create_creatium_course', ASKED);
    await work();
    expect(await rows()).toMatchObject([{ status: 'making', lessonId: 'lesson-1' }]);
    answers[path] = whole;
    await work();
    expect(await rows()).toMatchObject([{ status: 'ready' }]);
    expect(await drafts()).toHaveLength(1);
  });

  describe('when somebody got to the draft first', () => {
    /** The first try leaves the draft empty, because the files cannot be stored. */
    async function waiting() {
      const made = await world();
      const { store, use, work, drafts } = made;
      const put = vi.spyOn(store, 'put').mockRejectedValue(new Error('storage is away'));
      await use('create_creatium_course', ASKED);
      await work();
      put.mockRestore();
      const [draft] = await drafts();
      const edit = (values: Partial<typeof courses.$inferInsert>) =>
        t.db.update(courses).set(values).where(eq(courses.id, draft.id));
      return { ...made, draft, edit };
    }
    const LINK = {
      kind: 'link',
      contentUrl: 'https://example.test/',
      completionRule: 'on_open',
    } as const;

    it('leaves what they put in it, and brings the lesson in as a new draft', async () => {
      const { work, drafts, rows, draft, edit } = await waiting();
      await edit({ ...LINK, published: true });
      await work();
      const [row] = await rows();
      expect(row.status).toBe('ready');
      expect(row.courseId).not.toBe(draft.id);
      const all = await drafts();
      expect(all).toHaveLength(2);
      expect(all.find(({ id }) => id === draft.id)).toMatchObject({ ...LINK, published: true });
      expect(all.find(({ id }) => id === row.courseId)).toMatchObject({ kind: 'scorm' });
    });

    it('brings the lesson in as a new draft when they deleted it between two tries', async () => {
      const { work, drafts, rows, draft, edit } = await waiting();
      await edit({ deletedAt: new Date() });
      await work();
      const [row] = await rows();
      expect(row.status).toBe('ready');
      expect(row.courseId).not.toBe(draft.id);
      expect(await drafts()).toMatchObject([{ id: row.courseId, kind: 'scorm' }]);
    });

    it('keeps the title they gave it when the lesson arrives', async () => {
      const { work, drafts, edit } = await waiting();
      await edit({ title: 'Ladders at work' });
      await work();
      expect(await drafts()).toMatchObject([{ title: 'Ladders at work', kind: 'scorm' }]);
    });

    it('takes the newest description into a draft that nobody touched', async () => {
      const { use, work, drafts, draft } = await waiting();
      await use('create_creatium_course', { ...ASKED, description: 'New words' });
      await work();
      expect(await drafts()).toMatchObject([
        { id: draft.id, description: 'New words', kind: 'scorm' },
      ]);
    });

    it('leaves the description of a draft that somebody worked on', async () => {
      const { use, work, drafts, edit } = await waiting();
      await edit({ description: 'By hand' });
      await use('create_creatium_course', { ...ASKED, description: 'New words' });
      await work();
      expect(await drafts()).toMatchObject([{ description: 'By hand', kind: 'scorm' }]);
    });

    it('deletes the draft on giving up only when nobody touched it', async () => {
      const { answers, work, drafts, rows, edit } = await waiting();
      await edit({ title: 'Ladders at work' });
      answers['/delivery/scorm/lesson/lesson-1'] = refused(404);
      await work();
      expect(await rows()).toMatchObject([{ status: 'failed', courseId: null }]);
      expect(await drafts()).toMatchObject([{ title: 'Ladders at work', kind: null }]);
    });

    it('deletes an untouched draft on giving up', async () => {
      const { answers, work, drafts } = await waiting();
      answers['/delivery/scorm/lesson/lesson-1'] = refused(404);
      await work();
      expect(await drafts()).toEqual([]);
    });

    it('does not put the lesson in when it is filled during the download', async () => {
      const { store, work, drafts, edit, rows } = await waiting();
      const real = store.put.bind(store);
      vi.spyOn(store, 'put').mockImplementation(async (...args) => {
        await edit(LINK);
        return real(...args);
      });
      await work();
      expect(await drafts()).toMatchObject([LINK]);
      expect(await rows()).toMatchObject([{ status: 'making' }]);
    });
  });

  it('never uses an id from Creatium that is not one', async () => {
    const { answers, use, send, work } = await world();
    answers['/jobs/job_1'] = data({ status: 'succeeded', result: { lessonId: '../../auth/me' } });
    await use('create_creatium_course', ASKED);
    await work();
    expect(send.mock.calls.some(([url]) => String(url).includes('auth/me'))).toBe(false);
  });

  it('logs neither the key nor what the author wrote', async () => {
    const { answers, use, work, log } = await world();
    answers['/jobs/job_1'] = refused(503);
    await use('create_creatium_course', ASKED);
    await work();
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/sk_live|Our rules|Ladder/);
  });
});

describe('starting from a course that Creatium made', () => {
  const CHANGES = { title: 'Scaffolding', changes: 'Make it about scaffolding' };
  async function withCourse() {
    const w = await world();
    await w.use('create_creatium_course', ASKED);
    await w.work();
    const [first] = await w.drafts();
    const remix = (courseId = first.id) => w.use('remix_creatium_course', { courseId, ...CHANGES });
    return { ...w, first, remix };
  }

  it('brings in a new draft made from its lesson, and leaves the first as it was', async () => {
    const { first, remix, sent, work, drafts, rows } = await withCourse();
    expect((await remix()).isError).toBe(false);
    const [[, request]] = sent('/lessons/lesson-1/remix');
    expect(JSON.parse(String(request?.body))).toEqual({
      name: 'Scaffolding',
      instruction: 'Make it about scaffolding',
      generateNarrationAudio: true,
      generateVideo: true,
      publish: true,
      accessType: 'anyone',
    });
    await work();
    const [before, made] = (await drafts()).sort((a, b) => +a.createdAt - +b.createdAt);
    expect(before).toEqual(first);
    expect(made).toMatchObject({ title: 'Scaffolding', kind: 'scorm', published: false });
    const lessons = (await rows()).map(({ lessonId, fromLessonId }) => [lessonId, fromLessonId]);
    expect(lessons).toEqual(
      expect.arrayContaining([
        ['lesson-1', null],
        ['lesson-2', 'lesson-1'],
      ]),
    );
  });

  it('is one course when the chat asks for the same twice', async () => {
    const { remix, sent } = await withCourse();
    await remix();
    await remix();
    expect(sent('/lessons/lesson-1/remix')).toHaveLength(1);
  });

  it('takes the newest description while the remix is being made', async () => {
    const { first, use, sent, work, drafts } = await withCourse();
    const asked = { courseId: first.id, ...CHANGES };
    await use('remix_creatium_course', { ...asked, description: 'Old words' });
    await use('remix_creatium_course', { ...asked, description: 'New words' });
    await work();
    expect(sent('/lessons/lesson-1/remix')).toHaveLength(1);
    const made = (await drafts()).find(({ id }) => id !== first.id);
    expect(made?.description).toBe('New words');
  });

  it('says so when the lesson to start from is not in the Creatium account', async () => {
    const { answers, remix, rows } = await withCourse();
    answers['/lessons/lesson-1/remix'] = refused(404);
    const { isError, text } = await remix();
    expect(isError).toBe(true);
    expect(text).toMatch(/could not find the lesson to start from/);
    expect(await rows()).toContainEqual(expect.objectContaining({ problem: 'lesson_gone' }));
  });

  it('refuses a course Creatium did not make, and one of another organization', async () => {
    const { org, remix, send } = await withCourse();
    const theirs = await withCourse();
    const [other] = await t.db
      .insert(courses)
      .values({ organisationId: org, title: 'By hand' })
      .returning();
    send.mockClear();
    for (const id of [other.id, theirs.first.id, crypto.randomUUID()]) {
      expect(await remix(id)).toMatchObject({
        isError: true,
        text: expect.stringMatching(/Only a course that Creatium made here/),
      });
    }
    expect(send).not.toHaveBeenCalled();
  });

  it('neither starts from a course that was deleted since, nor lists it', async () => {
    const { first, remix, use, send } = await withCourse();
    await t.db.update(courses).set({ deletedAt: new Date() }).where(eq(courses.id, first.id));
    send.mockClear();
    expect((await remix()).isError).toBe(true);
    expect(send).not.toHaveBeenCalled();
    const { items } = JSON.parse((await use('list_creatium_courses', { whose: 'everyone' })).text);
    expect(items).toEqual([]);
  });

  it('can start from what a colleague made, and never lists another organization', async () => {
    const { first, use } = await withCourse();
    await withCourse();
    await t.db.update(creatiumCourses).set({ askedBy: null });
    expect(JSON.parse((await use('list_creatium_courses')).text).items).toEqual([]);
    const { items } = JSON.parse((await use('list_creatium_courses', { whose: 'everyone' })).text);
    expect(items).toMatchObject([{ courseId: first.id }]);
  });
});

describe('the cost', () => {
  const cost = async (use: (name: string, args?: object) => Promise<{ text: string }>) =>
    JSON.parse((await use('estimate_creatium_course', { slideCount: 12 })).text);

  it('is asked for the steps a course is made with, and makes nothing', async () => {
    const { use, sent, rows } = await world();
    expect((await cost(use)).message).toBe(
      'About 126 tokens. Pictures are charged on top. The organization has 2,000 tokens.',
    );
    const [[, request]] = sent('/lessons/estimate');
    expect(JSON.parse(String(request?.body))).toEqual({
      slideCount: 12,
      generateNarrationAudio: true,
      generateVideo: true,
    });
    expect(await rows()).toEqual([]);
  });

  it('says when there are too few tokens', async () => {
    const { answers, use } = await world();
    answers['/lessons/estimate'] = data({ estimate: 125, balance: 20 });
    expect((await cost(use)).message).toMatch(/That is not enough/);
  });

  it.each<[string, Answer]>([
    ['does not know the question yet', refused(404)],
    ['cannot read its prices', data({ estimate: null, balance: 20 })],
  ])('is unknown, not made up, when Creatium %s', async (_when, answer) => {
    const { answers, use } = await world();
    answers['/lessons/estimate'] = answer;
    expect(await cost(use)).toMatchObject({
      estimate: null,
      message: expect.stringMatching(/could not say/),
    });
  });
});

describe('when Creatium refuses a question', () => {
  it.each([
    [400, /may have no presenter/],
    [401, /refused the saved key/],
    [402, /reached a limit/],
    [403, /may not make lessons/],
    [422, /may have no presenter/],
    [429, /reached a limit/],
    [503, /did not answer/],
  ])('says for a %i what would help', async (code, words) => {
    const { answers, use } = await world();
    answers['/lessons/estimate'] = refused(code);
    const { isError, text } = await use('estimate_creatium_course', { slideCount: 12 });
    expect(isError).toBe(true);
    expect(text).toMatch(words);
  });
});

describe('several courses at once', () => {
  const DOWNLOAD = '/delivery/scorm/lesson/';
  const stops: (() => Promise<void>)[] = [];
  afterEach(async () => {
    await Promise.all(stops.splice(0).map((stop) => stop()));
  });

  /** Courses that Creatium has finished, whose downloads last until they are let go. */
  async function downloading(count: number) {
    const made = await world();
    const { answers, use, rows, start, sent } = made;
    const letGo: (() => void)[] = [];
    answers[`${DOWNLOAD}slow`] = () =>
      new Promise((resolve) => {
        letGo.push(() => resolve(new Response(new Uint8Array(PACKAGE))));
      });
    await use('create_creatium_course', ASKED);
    const [{ id: _id, ...row }] = await rows();
    await t.db.delete(creatiumCourses);
    const finished = { ...row, jobId: 'job_1', nextLookAt: new Date(0) };
    /** Straight into the table: one organization cannot ask for this many. */
    const add = (lessonId: string, title: string) =>
      t.db.insert(creatiumCourses).values({ ...finished, lessonId, title });
    for (let nr = 1; nr <= count; nr += 1) {
      await add('slow', `Slow ${nr}`);
    }
    const stop = start();
    stops.push(async () => {
      letGo.forEach((go) => go());
      await stop();
    });
    const started = () => sent(`${DOWNLOAD}slow`).map(([url]) => String(url));
    const ready = async () =>
      (await rows()).filter(({ status }) => status === 'ready').map(({ title }) => title);
    return { ...made, add, letGo, stop, started, ready };
  }
  const aFewLooks = () => new Promise((resolve) => setTimeout(resolve, 200));

  it('brings in one that falls due while another is still downloading', async () => {
    const { add, started, ready } = await downloading(1);
    await vi.waitFor(() => expect(started()).toHaveLength(1));
    await aFewLooks();
    await add('lesson-1', 'Quick');
    await vi.waitFor(async () => expect(await ready()).toEqual(['Quick']), 5000);
    expect(started()).toHaveLength(1);
  });

  it('works on three at most, and never on the same one twice', async () => {
    const { letGo, started, ready } = await downloading(4);
    await vi.waitFor(() => expect(started()).toHaveLength(3));
    await aFewLooks();
    expect(started()).toHaveLength(3);
    letGo[0]();
    await vi.waitFor(() => expect(started()).toHaveLength(4), 5000);
    expect(new Set(started()).size).toBe(4);
    letGo.forEach((go) => go());
    await vi.waitFor(async () => expect(await ready()).toHaveLength(4), 5000);
    expect(started()).toHaveLength(4);
  });

  it('finishes what it has when it is stopped, and starts no other', async () => {
    const { add, letGo, stop, started, ready } = await downloading(1);
    await vi.waitFor(() => expect(started()).toHaveLength(1));
    const stopped = stop();
    await add('lesson-1', 'Too late');
    letGo[0]();
    await stopped;
    expect(await ready()).toEqual(['Slow 1']);
    await aFewLooks();
    expect(await ready()).toEqual(['Slow 1']);
  });
});

describe('who can use it', () => {
  it('tells the assistant which tools send what the author wrote to another service', async () => {
    const { reachingOut } = await world();
    expect(await reachingOut()).toEqual(['create_creatium_course', 'remix_creatium_course']);
  });

  const TOOLS = [
    'get_creatium_options',
    'estimate_creatium_course',
    'create_creatium_course',
    'list_creatium_courses',
  ];

  it('offers themes and presenters by name, and nothing else about them', async () => {
    const { use, tools } = await world();
    expect(await tools()).toEqual(expect.arrayContaining(TOOLS));
    expect(JSON.parse((await use('get_creatium_options')).text)).toEqual({
      themes: [{ id: '7', name: 'Plain' }],
      presenters: [{ id: 'p1', name: 'Ada' }],
    });
  });

  it.each([
    ['may not manage courses', { role: 'manager' }],
    ['has an installation without writing', { writes: false }],
  ])('offers none of it to somebody who %s', async (_who, given) => {
    const { tools, use, send } = await world(given);
    expect((await tools()).filter((name) => TOOLS.includes(name))).toEqual([]);
    expect((await use('create_creatium_course', ASKED)).isError).toBe(true);
    expect(send).not.toHaveBeenCalled();
  });

  it('names no course that was deleted since', async () => {
    const { org, use, work, status } = await world();
    await use('create_creatium_course', ASKED);
    await work();
    expect(await status()).toMatchObject({ status: 'ready', courseId: expect.any(String) });
    await t.db
      .update(courses)
      .set({ deletedAt: new Date() })
      .where(eq(courses.organisationId, org));
    const message = expect.stringContaining('deleted since');
    expect(await status()).toMatchObject({ status: 'ready', courseId: null, message });
  });

  it('lists only what the caller asked for', async () => {
    const mine = await world();
    const theirs = await world();
    await theirs.use('create_creatium_course', ASKED);
    expect(JSON.parse((await mine.use('list_creatium_courses')).text)).toEqual({ items: [] });
  });
});
