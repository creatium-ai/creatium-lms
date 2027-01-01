import { Course, CourseModules, LibraryItem, ChoiceStart, LtiTool } from '@open-lms/contracts';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { schema } from '@open-lms/db';
import { deactivate } from '@open-lms/db/testing';
import { lti } from '@open-lms/standards';
import {
  LMS,
  ltiOptions,
  testTool,
  TOOL,
  formOf,
  type TestTool,
} from '../../__tests__/lti-tool.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let world: World;
let tool: TestTool;
let admin: Actor;

beforeAll(async () => {
  tool = await testTool(() => world.server);
  world = await openWorld({ lti: ltiOptions({ fetch: tool.fetch, addonHosts: [HOST] }) });
  admin = await world.actor(['it_admin']);
});

afterAll(async () => {
  await world.close();
});

const HOST = new URL(TOOL).hostname;
const { DL, CLAIMS } = lti;
const url = TOOL + '/lesson';
const item = { type: 'ltiResourceLink', url, title: '<i>Maps</i>', custom: { activity: 'one' } };
const deepLinkUrl = TOOL + '/list';

async function picker(author = admin) {
  const saved = await admin.call(
    'post',
    '/admin/lti/tools',
    tool.registration({ deepLinkUrl, allowedFields: ['name', 'email', 'roles'] }),
  );
  const { id, platform } = LtiTool.parse(saved.body);
  const start = ChoiceStart.parse((await author.call('post', `/lti-tools/${id}/choices`)).body);
  const login = await tool.start(start);
  expect(login.url.searchParams.get('target_link_uri')).toBe(deepLinkUrl);
  expect((await tool.authenticate(login, {}, '').sent).status).toBe(403);
  const { sent, nonce } = tool.authenticate(login);
  const token = formOf((await sent).text).fields.id_token;
  const claims = await tool.verifyIdToken(token, platform.clientId, nonce);
  const settings = claims[DL + 'deep_linking_settings'] as {
    data: string;
    deep_link_return_url: string;
  };
  expect(settings).toMatchObject({
    accept_types: ['ltiResourceLink'],
    accept_multiple: false,
    accept_presentation_document_targets: ['window'],
  });
  expect(claims[CLAIMS.messageType]).toBe('LtiDeepLinkingRequest');
  expect(claims[CLAIMS.roles]).toEqual([]);
  expect(claims.name).toBeUndefined();
  const response = {
    nonce: crypto.randomUUID(),
    aud: LMS,
    [CLAIMS.messageType]: 'LtiDeepLinkingResponse',
    [CLAIMS.version]: '1.3.0',
    [CLAIMS.deploymentId]: platform.deploymentId,
    [DL + 'data']: settings.data,
    [DL + 'content_items']: [item],
  };
  const post = (JWT: string) =>
    tool.raw().post(new URL(settings.deep_link_return_url).pathname).type('form').send({ JWT });
  const sign = (extra: object = {}, sender = tool) =>
    sender.assertion(platform.clientId, { ...response, ...extra });
  const read = (actor = author) => actor.call('get', '/lti-choices/' + start.launchId);
  const content = { kind: 'lti', toolId: id, url, choiceId: start.launchId };
  return { post, sign, read, content, id };
}

it('a lesson opens only at an address on the list', async () => {
  const elsewhere = { ...item, url: 'https://elsewhere.example.test/lesson' };
  const given = { [DL + 'content_items']: [elsewhere] };
  const byHand = await picker();
  expect((await byHand.post(await byHand.sign(given))).status).toBe(200);

  const { post, sign, id } = await picker();
  await world.db.insert(schema.ltiAddons).values({
    ...{ toolId: id, organisationId: world.org, domain: HOST, hosts: [HOST], maker: 'A maker' },
    asked: { fields: [], roster: 'off', events: [] },
  });
  expect((await post(await sign(given))).status).toBe(400);
  expect((await post(await sign())).status).toBe(200);
});

it('returns only to the author and launches with the verified parameters', async () => {
  const { post, sign, read, content } = await picker();
  const jwt = await sign();
  expect((await post(jwt)).status).toBe(200);
  expect((await post(jwt)).status).toBe(400);
  expect((await read()).body).toEqual({ status: 'chosen', title: 'Maps', url });
  const other = await world.actor(['it_admin']);
  expect((await read(other)).body).toEqual({ status: 'expired' });
  const create = (actor: Actor, values: object) =>
    actor.call('post', '/courses', { title: 'Maps', content: values });
  expect((await create(other, content)).status).toBeGreaterThanOrEqual(400);
  expect((await create(admin, { ...content, url: TOOL })).status).toBeGreaterThanOrEqual(400);
  expect((await create(admin, { ...content, custom: { a: 'x' } })).status).toBe(400);
  const saved = await create(admin, content);
  expect(saved.status).toBe(201);
  const { id: courseId } = saved.body as { id: string };
  await world.db
    .update(schema.courses)
    .set({ published: true })
    .where(eq(schema.courses.id, courseId));
  await world.db
    .insert(schema.enrolments)
    .values({ organisationId: world.org, userId: admin.id, courseId });
  const launched = await admin.call('post', '/me/courses/' + courseId + '/launch');
  const login = await tool.start(ChoiceStart.parse(launched.body.lti));
  const { sent, nonce } = tool.authenticate(login);
  const claims = await tool.verifyIdToken(
    formOf((await sent).text).fields.id_token,
    login.url.searchParams.get('client_id') ?? '',
    nonce,
  );
  expect(claims[CLAIMS.custom]).toEqual(item.custom);
});

it('binds a keyed course creation to the choice author and replays it after expiry', async () => {
  const { post, sign, read, content } = await picker();
  expect((await post(await sign())).status).toBe(200);
  const body = { title: 'Maps with a retry key', content, key: crypto.randomUUID() };
  const create = (actor: Actor) => actor.call('post', '/courses', body);
  const first = await create(admin);
  expect(first.status).toBe(201);
  const course = Course.parse(first.body);

  const other = await world.actor(['it_admin']);
  const refused = await create(other);
  expect(refused.status).toBe(400);
  expect(refused.body).toMatchObject({
    error: { code: 'validation_failed', details: [{ path: 'content.choiceId' }] },
  });
  expect((await read()).body).toEqual({ status: 'chosen', title: 'Maps', url });

  await world.db
    .update(schema.ltiChoices)
    .set({ expiresAt: new Date(0) })
    .where(eq(schema.ltiChoices.id, content.choiceId));
  expect((await read()).body).toEqual({ status: 'expired' });
  const again = await create(admin);
  expect(again.status).toBe(201);
  expect(Course.parse(again.body)).toEqual(course);

  const rows = await world.db
    .select({ id: schema.courses.id, params: schema.courses.ltiParams })
    .from(schema.courses)
    .where(eq(schema.courses.ltiToolId, content.toolId));
  expect(rows).toHaveLength(1);
  expect(rows[0].id).toBe(course.id);
  expect(JSON.parse(rows[0].params ?? 'null')).toEqual({
    choiceId: content.choiceId,
    toolId: content.toolId,
    url,
    custom: item.custom,
  });
  const { auditEvents } = schema;
  expect(
    await world.db.$count(
      auditEvents,
      and(eq(auditEvents.targetId, course.id), eq(auditEvents.action, 'course.created')),
    ),
  ).toBe(1);
});

it('refuses other keys, algorithms, claims and items without spending the choice', async () => {
  const { sign, post, read } = await picker();
  const other = await testTool(() => world.server);
  expect((await post(await sign({}, other))).status).toBe(400);
  expect((await post('eyJhbGciOiJub25lIn0.e30.')).status).toBe(400);
  const invalid = [
    { iss: 'other' },
    { aud: 'other' },
    { aud: [LMS, 'other'] },
    { azp: 'other' },
    { exp: 1 },
    { iat: Date.now() },
    { nonce: undefined },
    { [DL + 'data']: 'wrong' },
    { [CLAIMS.messageType]: 'other' },
    { [CLAIMS.version]: 'other' },
    { [CLAIMS.deploymentId]: 'wrong' },
  ];
  for (const change of invalid) {
    expect((await post(await sign(change))).status).toBe(400);
  }
  for (const items of [
    [item, item],
    [{ type: 'html' }],
    [{ ...item, url: 'http://tool.test' }],
    [{ ...item, url: 'https://a:b@tool.test' }],
    [{ ...item, custom: { id: 1 } }],
  ]) {
    expect((await post(await sign({ [DL + 'content_items']: items }))).status).toBe(400);
  }
  expect((await read()).body).toEqual({ status: 'waiting' });
});
it.each(['empty', 'error'])('reports a signed %s response', async (status) => {
  const { sign, post, read } = await picker();
  const change =
    status === 'error' ? { [DL + 'errormsg']: 'private' } : { [DL + 'content_items']: [] };
  expect((await post(await sign(change))).status).toBe(200);
  expect((await read()).body).toEqual({ status });
});
it('checks active status again', async () => {
  const author = await world.actor(['it_admin']);
  const { sign, post } = await picker(author);
  await deactivate(world.db, author.id);
  expect((await post(await sign())).status).toBe(400);
});

it('keeps verified parameters on lessons and copies from the library and clears them on edit', async () => {
  const { sign, post, content } = await picker();
  expect((await post(await sign())).status).toBe(200);
  const lesson = { title: 'Maps', content };
  const library = LibraryItem.parse((await admin.call('post', '/library-items', lesson)).body);
  const course = Course.parse((await admin.call('post', '/courses', { title: 'Geography' })).body);
  const path = '/courses/' + course.id + '/modules';
  const saved = await admin.call('put', path, {
    revision: 0,
    modules: [{ title: 'Maps', items: [lesson, { libraryItemId: library.id }] }],
  });
  const { revision, modules } = CourseModules.parse(saved.body);
  const [first, second] = modules[0].items;
  const read = () =>
    world.db.select().from(schema.courseItems).where(eq(schema.courseItems.courseId, course.id));
  const rows = await read();
  expect(rows).toHaveLength(2);
  for (const row of rows) {
    expect(JSON.parse(row.ltiParams ?? 'null')).toMatchObject({ custom: item.custom });
  }
  await world.db.delete(schema.ltiChoices).where(eq(schema.ltiChoices.id, content.choiceId));
  const retry = [
    { ...lesson, id: first.id },
    { id: second.id, title: 'Maps' },
  ];
  const again = await admin.call('put', path, {
    revision,
    modules: [{ id: modules[0].id, title: 'Maps', items: retry }],
  });
  expect(again.status).toBe(200);
  expect((await read()).find((row) => row.id === first.id)?.ltiParams).toBe(rows[0].ltiParams);
  const change = {
    ...lesson,
    id: first.id,
    content: { kind: 'lti', toolId: content.toolId, url: TOOL + '/different' },
  };
  const items = [change, { id: second.id, title: 'Kept' }];
  const result = await admin.call('put', path, {
    revision: CourseModules.parse(again.body).revision,
    modules: [{ id: modules[0].id, title: 'Maps', items }],
  });
  expect(result.status).toBe(200);
  const after = await read();
  expect(after.find((row) => row.id === first.id)?.ltiParams).toBeNull();
  expect(after.find((row) => row.id === second.id)?.ltiParams).toBe(rows[0].ltiParams);
});

it('refuses a choice after the author loses permission', async () => {
  const author = await world.actor(['author']);
  const { sign, post } = await picker(author);
  await world.db.delete(schema.roleAssignments).where(eq(schema.roleAssignments.userId, author.id));
  expect((await post(await sign())).status).toBe(400);
});
it('cannot return to a removed tool or an expired session', async () => {
  const removed = await picker();
  expect((await admin.call('delete', '/admin/lti/tools/' + removed.id)).status).toBe(204);
  expect((await removed.post(await removed.sign())).status).toBe(400);
  const expired = await picker();
  await world.db
    .update(schema.ltiChoices)
    .set({ expiresAt: new Date(0) })
    .where(eq(schema.ltiChoices.id, expired.content.choiceId));
  expect((await expired.post(await expired.sign())).status).toBe(400);
  expect((await expired.read()).body).toEqual({ status: 'expired' });
});
it('cannot start without author access or a picker in this company', async () => {
  const { id } = LtiTool.parse(
    (await admin.call('post', '/admin/lti/tools', tool.registration())).body,
  );
  const path = '/lti-tools/' + id + '/choices';
  expect((await admin.call('post', path)).status).toBe(404);
  expect((await (await world.actor()).call('post', path)).status).toBe(403);
  const active = await picker();
  const other = await world.actor(['it_admin'], world.otherOrg);
  expect((await other.call('post', '/lti-tools/' + active.id + '/choices')).status).toBe(404);
});

it('uses the registered launch address if the resource has none', async () => {
  const { sign, post, read } = await picker();
  const items = [{ type: 'ltiResourceLink', text: '<p>Compass</p>' }];
  expect((await post(await sign({ [DL + 'content_items']: items }))).status).toBe(200);
  expect((await read()).body).toEqual({
    status: 'chosen',
    title: 'Compass',
    url: TOOL + '/launch',
  });
});

it('shares the instructor role and only the allowed fields on a connected install', async () => {
  const connected = await openWorld({ lti: ltiOptions({ installMode: 'connected' }) });
  try {
    const provider = await testTool(() => connected.server);
    const actor = await connected.actor(['it_admin']);
    const registration = provider.registration({ deepLinkUrl, allowedFields: ['roles', 'email'] });
    const saved = await actor.call('post', '/admin/lti/tools', registration);
    const { id, platform } = LtiTool.parse(saved.body);
    const response = await actor.call('post', '/lti-tools/' + id + '/choices');
    const login = await provider.start(ChoiceStart.parse(response.body));
    const { sent, nonce } = provider.authenticate(login);
    const token = formOf((await sent).text).fields.id_token;
    const claims = await provider.verifyIdToken(token, platform.clientId, nonce);
    expect(claims[CLAIMS.roles]).toEqual([lti.INSTRUCTOR_ROLE]);
    expect(claims.email).toBeTypeOf('string');
    expect(claims.name).toBeUndefined();
  } finally {
    await connected.close();
  }
});

it('reuses stored parameters only at the saved address after expiry', async () => {
  const { post, sign, content } = await picker();
  expect((await post(await sign())).status).toBe(200);
  const body = { title: 'Maps', content };
  const course = Course.parse((await admin.call('post', '/courses', body)).body);
  const library = LibraryItem.parse((await admin.call('post', '/library-items', body)).body);
  await world.db
    .update(schema.ltiChoices)
    .set({ expiresAt: new Date(0) })
    .where(eq(schema.ltiChoices.id, content.choiceId));
  const other = { ...content, choiceId: crypto.randomUUID() };
  const changed = await admin.call('patch', '/courses/' + course.id, { content: other });
  expect(changed.status).toBe(400);
  expect(JSON.stringify(changed.body)).toContain('The time to use this choice ran out.');
  const retry = await admin.call('patch', '/courses/' + course.id, { content });
  expect(retry.status).toBe(200);
  expect((await admin.call('patch', '/library-items/' + library.id, { content })).status).toBe(200);
  for (const table of [schema.courses, schema.libraryItems] as const) {
    const rows = await world.db
      .select({ params: table.ltiParams })
      .from(table)
      .where(eq(table.ltiToolId, content.toolId));
    expect(JSON.parse(rows[0].params ?? 'null')).toMatchObject({ custom: item.custom });
  }
});
it('explains a lost choice on a new item', async () => {
  const { content } = await picker();
  await world.db.delete(schema.ltiChoices).where(eq(schema.ltiChoices.id, content.choiceId));
  const response = await admin.call('post', '/courses', { title: 'Maps', content });
  expect(response.status).toBe(400);
  expect(JSON.stringify(response.body)).toContain('The time to use this choice ran out.');
});

it('returns browser pages for oversized posts and database failures', async () => {
  const { post, content } = await picker();
  const large = await post('x'.repeat(600_000));
  expect([large.status, large.type]).toEqual([400, 'text/html']);
  const spy = vi.spyOn(world.db, 'select').mockImplementationOnce(() => {
    throw new Error('unavailable');
  });
  try {
    const broken = await post('opaque');
    expect([broken.status, broken.type]).toEqual([500, 'text/html']);
    expect(world.logLines()).toContainEqual(
      expect.objectContaining({ launchId: content.choiceId, msg: 'lti launch failed' }),
    );
  } finally {
    spy.mockRestore();
  }
});
it('logs the key lookup failure without the assertion', async () => {
  const { id, post, sign } = await picker();
  await world.db
    .update(schema.ltiTools)
    .set({ jwksUrl: TOOL + '/missing' })
    .where(eq(schema.ltiTools.id, id));
  const jwt = await sign();
  expect((await post(jwt)).status).toBe(400);
  const lines = world.logLines().filter((line) => line.toolId === id);
  expect(lines).toContainEqual(
    expect.objectContaining({ msg: 'lti tool keys unavailable', reason: expect.any(String) }),
  );
  expect(JSON.stringify(lines)).not.toContain(jwt);
});
it('accepts all fifty full-length Chinese values', async () => {
  const { sign, post } = await picker();
  const custom = Object.fromEntries(
    Array.from({ length: 50 }, (_, i) => [String(i), '课'.repeat(1024)]),
  );
  const jwt = await sign({ [DL + 'content_items']: [{ ...item, custom }] });
  expect((await post(jwt)).status).toBe(200);
});
