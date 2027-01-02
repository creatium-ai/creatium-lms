import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { schema } from '@open-lms/db';
import { seedCourse } from '@open-lms/db/testing';
import { createApp } from '../../app.js';
import { LMS, ltiOptions, testTool, TOOL, type TestTool } from '../../__tests__/lti-tool.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { type SealingKeys } from '../../lti/sealing.js';
import { ltiSettings } from '../../lti/settings.js';

let world: World;
let tool: TestTool;
let admin: Actor;

beforeAll(async () => {
  tool = await testTool(() => world.server);
  world = await openWorld({ lti: ltiOptions({ fetch: tool.fetch }) });
  admin = await world.actor(['it_admin']);
});

afterAll(async () => {
  await world.close();
});

const auditOf = (targetId: string) =>
  world.db
    .select()
    .from(schema.auditEvents)
    .then((rows) => rows.filter((r) => r.targetId === targetId));

describe('registering an LTI tool', () => {
  it('answers with what to enter at the tool, and records it', async () => {
    const res = await admin.call('post', '/admin/lti/tools', tool.registration());
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      key: { kind: 'jwks_url', url: `${TOOL}/jwks` },
      allowedFields: [],
      platform: {
        issuer: LMS,
        authenticationUrl: `${LMS}/lti/auth`,
        tokenUrl: `${LMS}/lti/token`,
        jwksUrl: `${LMS}/lti/jwks`,
      },
    });
    const { id } = res.body as { id: string };
    expect((await auditOf(id)).map((row) => row.action)).toEqual(['lti_tool.registered']);
  });

  it('takes a pasted PEM public key and refuses a private one', async () => {
    const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const pem = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const pasted = await admin.call(
      'post',
      '/admin/lti/tools',
      tool.registration({ key: { kind: 'public_key', key: pem } }),
    );
    expect(pasted.status).toBe(201);
    expect(pasted.body).toMatchObject({ key: { kind: 'public_key', key: { kty: 'RSA' } } });
    const secret = pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    const refused = await admin.call(
      'post',
      '/admin/lti/tools',
      tool.registration({ key: { kind: 'public_key', key: secret } }),
    );
    expect(refused.status).toBe(400);
    expect(JSON.stringify(refused.body)).toContain('private key');
  });

  it('refuses a plain http address', async () => {
    const res = await admin.call(
      'post',
      '/admin/lti/tools',
      tool.registration({ redirectUris: ['http://tool.example.test/launch'] }),
    );
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: { details: [{ path: 'redirectUris' }] } });
    const key = { kind: 'jwks_url', url: 'http://tool.example.test/jwks' };
    const plainKey = await admin.call('post', '/admin/lti/tools', tool.registration({ key }));
    expect(plainKey.status).toBe(400);
    expect(plainKey.body).toMatchObject({ error: { details: [{ path: 'key.url' }] } });
  });

  it.each([
    ['name', { name: 'Role\0play' }, 'body.name'],
    ['custom value', { custom: { unit: 'a\0b' } }, 'body.custom.unit'],
  ])('refuses a control character in its %s, now and later', async (_what, change, path) => {
    const made = await admin.call('post', '/admin/lti/tools', tool.registration());
    const { id } = made.body as { id: string };
    const refusals = [
      await admin.call('post', '/admin/lti/tools', tool.registration(change)),
      await admin.call('patch', `/admin/lti/tools/${id}`, change),
    ];
    for (const res of refusals) {
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({
        error: { details: [{ path, message: 'Control characters are not allowed' }] },
      });
    }
  });

  it('keeps the lines of a custom value and the capital letters of its name', async () => {
    const custom = { courseNotes: 'one\ntwo\tthree', coursenotes: '' };
    const res = await admin.call('post', '/admin/lti/tools', tool.registration({ custom }));
    expect(res.body).toMatchObject({ custom });
  });

  it('is only for those who manage the platform', async () => {
    const author = await world.actor(['author']);
    expect((await author.call('post', '/admin/lti/tools', tool.registration())).status).toBe(403);
    expect((await author.call('get', '/admin/lti/tools')).status).toBe(403);
  });
});

describe('changing what a tool is told, with what was seen', () => {
  const change = async (now: string[], body: object) => {
    const made = await admin.call(
      'post',
      '/admin/lti/tools',
      tool.registration({ allowedFields: now }),
    );
    const path = `/admin/lti/tools/${(made.body as { id: string }).id}`;
    const res = await admin.call('patch', path, body);
    return { res, saved: (await admin.call('get', path)).body };
  };
  const mine = { name: 'Mine', allowedFields: ['email', 'roles'] };

  it('is refused by name, and writes nothing, when someone else changed it first', async () => {
    const { res, saved } = await change([], { ...mine, was: { allowedFields: ['email'] } });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({
      error: { code: 'conflict', details: [{ path: 'allowedFields' }] },
    });
    expect(saved).toMatchObject({ allowedFields: [] });
    expect(saved).not.toMatchObject({ name: 'Mine' });
  });

  it.each([
    ['nobody did', ['email'], { was: { allowedFields: ['email'] } }],
    ['it is asked again after a lost answer', mine.allowedFields, { was: { allowedFields: [] } }],
    ['the caller does not say what it saw', ['name'], {}],
  ])('is saved when %s', async (_, now, seen) => {
    const { res, saved } = await change(now, { ...mine, ...seen });
    expect(res.status).toBe(200);
    expect(saved).toMatchObject(mine);
  });
});

describe('changing the redirect addresses and custom parameters, with what was seen', () => {
  const [A, B, C] = ['a', 'b', 'c'].map((name) => `https://tool.example.org/${name}`);
  const change = async (body: object) => {
    const seen = { redirectUris: [A], custom: { level: 'one' } };
    const made = await admin.call('post', '/admin/lti/tools', tool.registration(seen));
    const path = `/admin/lti/tools/${(made.body as { id: string }).id}`;
    const theirs = { redirectUris: [A, B], custom: { level: 'two' } };
    await admin.call('patch', path, theirs);
    const res = await admin.call('patch', path, body);
    return { res, seen, theirs, saved: (await admin.call('get', path)).body };
  };
  const mine = { redirectUris: [A, C], custom: { level: 'three' } };

  it('is refused by name, and writes nothing, when someone else changed them first', async () => {
    const was = { redirectUris: [A], custom: { level: 'one' } };
    const { res, saved, theirs } = await change({ ...mine, was });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({
      error: { code: 'conflict', details: [{ path: 'redirectUris' }, { path: 'custom' }] },
    });
    expect(saved).toMatchObject(theirs);
  });

  it('is saved as before when the caller does not say what it saw of them', async () => {
    const { res, saved } = await change({ ...mine, was: { allowedFields: [] } });
    expect(res.status).toBe(200);
    expect(saved).toMatchObject(mine);
  });
});

describe('a registered tool', () => {
  it('is offered to course authors by name only', async () => {
    await admin.call('post', '/admin/lti/tools', tool.registration({ name: 'Roleplay studio' }));
    const author = await world.actor(['author']);
    const res = await author.call('get', '/lti-tools');
    expect(res.status).toBe(200);
    const items = (res.body as { items: object[] }).items;
    expect(items).toContainEqual({
      id: expect.any(String),
      name: 'Roleplay studio',
      hasResults: false,
    });
    expect(Object.keys(items[0])).toEqual(['id', 'name', 'hasResults']);
  });

  it('requires fresh confirmation to remove a tool another admin changed', async () => {
    const registration = await registeredTool({ name: 'Original tool' });
    const { id, updatedAt } = await registration.row();
    const path = `/admin/lti/tools/${id}`;
    const remove = (seen: string) =>
      admin.call('delete', `${path}?seenUpdatedAt=${encodeURIComponent(seen)}`);
    const rename = () => registration.save({ name: 'New setup' }, registration.colleague);
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      // The original and renamed tool would otherwise share one millisecond.
      vi.setSystemTime(updatedAt);
      expect((await rename()).status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
    const before = await registration.row();
    const audit = await auditOf(id);

    const stale = await remove(updatedAt.toISOString());
    expect(stale.status).toBe(409);
    expect(stale.body).toMatchObject({
      error: { code: 'conflict', details: [{ path: 'updatedAt' }] },
    });
    expect((await rename()).status).toBe(200);
    expect(await registration.row()).toEqual(before);
    expect(await auditOf(id)).toEqual(audit);

    const current = await admin.call('get', path);
    expect(current.body).toMatchObject({ name: 'New setup' });
    expect((await remove((current.body as { updatedAt: string }).updatedAt)).status).toBe(204);
    expect((await auditOf(id)).filter(({ action }) => action === 'lti_tool.removed')).toHaveLength(
      1,
    );
  });

  it('cannot be removed while a course launches it, and can after', async () => {
    const { id } = (await admin.call('post', '/admin/lti/tools', tool.registration())).body as {
      id: string;
    };
    const courseId = await seedCourse(world.db, world.org, {
      kind: 'lti',
      ltiToolId: id,
      contentUrl: `${TOOL}/launch`,
      completionRule: 'tool_reports',
    });
    expect((await admin.call('delete', `/admin/lti/tools/${id}`)).status).toBe(409);
    const stale = await admin.call(
      'delete',
      `/admin/lti/tools/${id}?seenUpdatedAt=2020-01-01T00:00:00Z`,
    );
    expect(stale.status).toBe(409);
    expect(stale.body).toMatchObject({
      error: { message: expect.stringContaining('1 course opens this tool') },
    });
    const author = await world.actor(['author']);
    const relinked = await author.call('patch', `/courses/${courseId}`, {
      content: { kind: 'link', url: 'https://example.test/page' },
    });
    expect(relinked.status).toBe(200);
    expect((await admin.call('delete', `/admin/lti/tools/${id}`)).status).toBe(204);
    expect((await admin.call('get', `/admin/lti/tools/${id}`)).status).toBe(404);
    expect((await auditOf(id)).map((row) => row.action)).toContain('lti_tool.removed');
  });

  it('can be chosen for a course, which then starts at the tool’s target link', async () => {
    const { id } = (await admin.call('post', '/admin/lti/tools', tool.registration())).body as {
      id: string;
    };
    const author = await world.actor(['author']);
    const res = await author.call('post', '/courses', {
      title: 'Coached practice',
      content: { kind: 'lti', toolId: id },
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ content: { kind: 'lti', toolId: id, url: `${TOOL}/launch` } });
    const plain = await author.call('post', '/courses', {
      title: 'Plain',
      content: { kind: 'lti', toolId: id, url: 'http://tool.example.test/launch' },
    });
    expect(plain.status).toBe(400);
    expect(plain.body).toMatchObject({ error: { details: [{ path: 'content.url' }] } });
    const unknown = await author.call('post', '/courses', {
      title: 'Nowhere',
      content: { kind: 'lti', toolId: crypto.randomUUID() },
    });
    expect(unknown.status).toBe(400);
  });
});

describe('testing a tool', () => {
  const saved = async (by: Actor) =>
    ((await by.call('post', '/admin/lti/tools', tool.registration())).body as { id: string }).id;

  it('calls the addresses that were saved', async () => {
    const res = await admin.call('post', `/admin/lti/tools/${await saved(admin)}/test`);
    expect(res.status).toBe(200);
    // The test tool serves its keys, and nothing at its login address.
    expect(res.body).toEqual({ login: 'not_found', key: 'usable' });
  });

  it('is only for those who manage the platform, and only for a tool that is there', async () => {
    const author = await world.actor(['author']);
    const path = `/admin/lti/tools/${await saved(admin)}/test`;
    expect((await author.call('post', path)).status).toBe(403);
    const gone = `/admin/lti/tools/${crypto.randomUUID()}/test`;
    expect((await admin.call('post', gone)).status).toBe(404);
  });

  it('stops after ten in a minute', async () => {
    const own = await openWorld({ lti: ltiOptions({ fetch: tool.fetch }) });
    try {
      const actor = await own.actor(['it_admin']);
      const path = `/admin/lti/tools/${await saved(actor)}/test`;
      for (let turn = 0; turn < 10; turn += 1) {
        expect((await actor.call('post', path)).status).toBe(200);
      }
      expect((await actor.call('post', path)).status).toBe(429);
    } finally {
      await own.close();
    }
  });
});

describe('what the install lets a tool know', () => {
  it.each([
    ['internal-only', false],
    ['connected', true],
  ] as const)('is said with the list: %s', async (installMode, sharesPersonData) => {
    const own = await openWorld({ lti: ltiOptions({ installMode }) });
    try {
      const res = await (await own.actor(['it_admin'])).call('get', '/admin/lti/tools');
      expect(res.body).toEqual({ items: [], sharesPersonData });
    } finally {
      await own.close();
    }
  });
});

describe('a tool saved while http was allowed', () => {
  it('is not taken for a course that would open at its http address', async () => {
    const { id } = (await admin.call('post', '/admin/lti/tools', tool.registration())).body as {
      id: string;
    };
    await world.db
      .update(schema.ltiTools)
      .set({ targetLinkUri: 'http://tool.example.test/launch' })
      .where(eq(schema.ltiTools.id, id));
    const author = await world.actor(['author']);
    const choose = (content: object) =>
      author.call('post', '/courses', {
        title: 'Coached',
        content: { kind: 'lti', toolId: id, ...content },
      });
    const inherited = await choose({});
    expect(inherited.status).toBe(400);
    expect(inherited.body).toMatchObject({ error: { details: [{ path: 'content.toolId' }] } });
    expect((await choose({ url: 'HTTP://tool.example.test/launch' })).status).toBe(400);
    expect((await choose({ url: `${TOOL}/launch` })).status).toBe(201);
  });
});

describe('platform keys', () => {
  it('rotate with the next key published at once and the current one kept', async () => {
    const before = (await admin.call('get', '/admin/lti/keys')).body as {
      items: { kid: string }[];
    };
    const rotated = await admin.call('post', '/admin/lti/keys/rotate');
    expect(rotated.status).toBe(201);
    const { kid, signsFrom } = rotated.body as { kid: string; signsFrom: string };
    expect(new Date(signsFrom).getTime()).toBeGreaterThan(Date.now() + 9 * 60_000);
    const after = (await admin.call('get', '/admin/lti/keys')).body as { items: { kid: string }[] };
    expect(after.items.map((key) => key.kid)).toEqual([
      ...(before.items.length > 0 ? before.items : after.items.slice(0, 1)).map((k) => k.kid),
      kid,
    ]);
    const published = (await tool.raw().get('/lti/jwks')).body as { keys: { kid: string }[] };
    expect(published.keys.map((key) => key.kid)).toContain(kid);
    expect((await auditOf(kid)).map((row) => row.action)).toEqual(['lti_key.rotated']);
  });

  it('change only while the operator changes keys where companies sign themselves up', async () => {
    const keys: SealingKeys = { current: randomBytes(32) };
    const { settings } = ltiOptions();
    if (!settings.ok) {
      throw new Error('LTI is on in these tests');
    }
    const lti = ltiOptions({
      settings: { ok: true, settings: { ...settings.settings, keyEncryptionKeys: keys } },
    });
    const shared = await openWorld({ lti });
    vi.stubEnv('COMPANY_SIGN_UP', 'true').stubEnv('COMPANY_ADDRESSES', 'true');
    try {
      const { call } = await shared.actor(['it_admin']);
      const rotate = async () => (await call('post', '/admin/lti/keys/rotate')).status;
      expect(await rotate()).toBe(403);
      expect(await shared.db.select().from(schema.ltiPlatformKeys)).toEqual([]);
      keys.previous = randomBytes(32);
      expect(await rotate()).toBe(201);
      delete keys.previous;
      expect(await rotate()).toBe(403);
      vi.stubEnv('COMPANY_SIGN_UP', 'false');
      expect(await rotate()).toBe(201);
    } finally {
      vi.unstubAllEnvs();
      await shared.close();
    }
  });
});

describe('an install without LTI settings', () => {
  const WITHOUT_LTI = {
    lti: { settings: ltiSettings({}), installMode: 'internal-only' as const },
  };

  it.each([
    ['get', '/admin/lti/tools'],
    ['get', `/admin/lti/tools/${crypto.randomUUID()}`],
    ['delete', `/admin/lti/tools/${crypto.randomUUID()}`],
    ['get', '/admin/lti/keys'],
  ] as const)('answers 503 to an admin at %s %s, with no tool registered', async (verb, path) => {
    const off = await openWorld(WITHOUT_LTI);
    try {
      const res = await (await off.actor(['it_admin'])).call(verb, path);
      expect(res.status).toBe(503);
      expect(res.body).toMatchObject({ error: { code: 'lti_unavailable' } });
    } finally {
      await off.close();
    }
  });

  it('answers 503 at every LTI address and says why in the code only', async () => {
    const off = createApp({ lti: { settings: ltiSettings({}), installMode: 'internal-only' } });
    for (const path of ['/lti/jwks', '/lti/token', '/lti/auth']) {
      const res = await request(off).get(path);
      expect(res.status).toBe(503);
      expect(res.body).toMatchObject({ error: { code: 'lti_unavailable' } });
    }
  });

  it('refuses to launch a tool course without counting it as started', async () => {
    const off = await openWorld(WITHOUT_LTI);
    try {
      const [{ id: ltiToolId }] = await off.db
        .insert(schema.ltiTools)
        .values({
          organisationId: off.org,
          name: 'Practice tool',
          loginUrl: `${TOOL}/login`,
          redirectUris: [`${TOOL}/launch`],
          jwksUrl: `${TOOL}/jwks`,
          targetLinkUri: `${TOOL}/launch`,
        })
        .returning();
      const courseId = await seedCourse(off.db, off.org, {
        kind: 'lti',
        ltiToolId,
        contentUrl: `${TOOL}/launch`,
        completionRule: 'tool_reports',
      });
      const learner = await off.actor();
      await off.db
        .insert(schema.enrolments)
        .values({ organisationId: off.org, userId: learner.id, courseId });

      const res = await learner.call('post', `/me/courses/${courseId}/launch`);

      expect(res.status).toBe(503);
      expect(res.body).toMatchObject({ error: { code: 'lti_unavailable' } });
      expect(await off.db.select().from(schema.attempts)).toEqual([]);
    } finally {
      await off.close();
    }
  });
});

const priorUrl = 'https://older.example.test/start';
const newerUrl = 'https://newer.example.test/start';
const staleUrl = 'https://stale.example.test/start';
const urlFields = ['loginUrl', 'targetLinkUri', 'deepLinkUrl'] as const;

async function registeredTool(overrides: Record<string, unknown> = {}) {
  const made = await admin.call('post', '/admin/lti/tools', tool.registration(overrides));
  expect(made.status).toBe(201);
  const { id } = made.body as { id: string };
  const path = '/admin/lti/tools/' + id;
  const colleague = await world.actor(['it_admin']);
  const row = async () => {
    const [stored] = await world.db
      .select()
      .from(schema.ltiTools)
      .where(eq(schema.ltiTools.id, id));
    return stored;
  };
  const changes = async () =>
    (await auditOf(id)).filter(({ action }) => action === 'lti_tool.changed');
  return {
    save: (body: object, as = admin) => as.call('patch', path, body),
    colleague,
    row,
    changes,
  };
}

it.each(urlFields)('refuses a stale change to %s and leaves the newer URL', async (field) => {
  const t = await registeredTool({ [field]: priorUrl });
  expect(
    (await t.save({ [field]: newerUrl, was: { [field]: priorUrl } }, t.colleague)).status,
  ).toBe(200);
  const before = await t.row();
  const beforeAudit = await t.changes();
  const stale = await t.save({ [field]: staleUrl, was: { [field]: priorUrl } });
  expect(stale.status).toBe(409);
  expect(stale.body.error.details).toContainEqual(expect.objectContaining({ path: field }));
  expect(await t.row()).toEqual(before);
  expect(await t.changes()).toEqual(beforeAudit);
});

it('compares an explicitly absent deep-link URL and prevents a stale clear from removing a new URL', async () => {
  const t = await registeredTool({ deepLinkUrl: null });
  expect((await t.row()).deepLinkUrl).toBeNull();
  expect((await t.save({ deepLinkUrl: priorUrl, was: { deepLinkUrl: null } })).status).toBe(200);
  expect(
    (await t.save({ deepLinkUrl: staleUrl, was: { deepLinkUrl: null } }, t.colleague)).status,
  ).toBe(409);
  expect((await t.save({ deepLinkUrl: null, was: { deepLinkUrl: priorUrl } })).status).toBe(200);
  expect((await t.row()).deepLinkUrl).toBeNull();
  expect(
    (await t.save({ deepLinkUrl: newerUrl, was: { deepLinkUrl: null } }, t.colleague)).status,
  ).toBe(200);
  expect((await t.save({ deepLinkUrl: null, was: { deepLinkUrl: priorUrl } })).status).toBe(409);
  expect((await t.row()).deepLinkUrl).toBe(newerUrl);
  expect(await t.changes()).toHaveLength(3);
});

it('accepts disjoint edits and an already-applied canonical URL without another audit', async () => {
  const t = await registeredTool({
    loginUrl: 'https://before.example.test/',
    targetLinkUri: priorUrl,
  });
  const original = 'https://BEFORE.example.test:443';
  const loginUrl = 'https://LOGIN.example.test:443';
  const login = { loginUrl, was: { loginUrl: original } };
  expect((await t.save(login)).status).toBe(200);
  expect(
    (await t.save({ targetLinkUri: newerUrl, was: { targetLinkUri: priorUrl } }, t.colleague))
      .status,
  ).toBe(200);
  expect((await t.save({ ...login, loginUrl: 'https://login.example.test/' })).status).toBe(200);
  expect(await t.row()).toMatchObject({
    loginUrl: 'https://login.example.test/',
    targetLinkUri: newerUrl,
  });
  expect(await t.changes()).toHaveLength(2);
});

it('does not collapse a non-root trailing slash when checking a stale path', async () => {
  const t = await registeredTool({ targetLinkUri: priorUrl });
  expect(
    (await t.save({ targetLinkUri: priorUrl + '/', was: { targetLinkUri: priorUrl } })).status,
  ).toBe(200);
  expect(
    (await t.save({ targetLinkUri: newerUrl, was: { targetLinkUri: priorUrl } }, t.colleague))
      .status,
  ).toBe(409);
  expect((await t.row()).targetLinkUri).toBe(priorUrl + '/');
});

it('reports field paths and validation messages without echoing URL values', async () => {
  const t = await registeredTool({ loginUrl: priorUrl });
  expect((await t.save({ loginUrl: newerUrl, was: { loginUrl: priorUrl } })).status).toBe(200);
  const refused = await t.save({ loginUrl: staleUrl, was: { loginUrl: priorUrl } }, t.colleague);
  expect(refused.status).toBe(409);
  const syntheticInvalid = 'not-a-url-SYNTHETIC_TEST_MARKER';
  const invalid = await t.save({ loginUrl: staleUrl, was: { loginUrl: syntheticInvalid } });
  expect(invalid.status).toBe(400);
  expect(invalid.body.error.details).toContainEqual(
    expect.objectContaining({ path: 'body.was.loginUrl' }),
  );
  const diagnostics = JSON.stringify([
    refused.body,
    invalid.body,
    world.logLines(),
    await t.changes(),
  ]);
  for (const value of [priorUrl, newerUrl, staleUrl, syntheticInvalid]) {
    expect(diagnostics.includes(value)).toBe(false);
  }
});
