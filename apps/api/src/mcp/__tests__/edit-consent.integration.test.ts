import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import { seedOrganisation } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { callsOn, EDIT_TOOLS } from './draft-calls.js';
import { openDraftWorld, type Assistant, type DraftWorld } from './draft-world.js';

// What a person agreed to before assistants could change drafts: "Create draft courses for me".
const OLD_GRANT = 'mcp:read mcp:write';
const NEW_GRANT = 'mcp:read mcp:write mcp:edit';
const CREATE = 'create_draft_course';
const METADATA = '/.well-known/oauth-protected-resource/mcp';

let w: DraftWorld;
let colleague: Assistant;
beforeAll(async () => {
  w = await openDraftWorld();
  colleague = await w.assistantOf();
});
afterAll(() => w.close());

/** The tools it is offered that make or change a draft. */
const changing = async (assistant: Assistant) =>
  (await assistant.tools())
    .map(({ name }) => name)
    .filter((name) => name === CREATE || EDIT_TOOLS.includes(name))
    .sort();
const ALL = [CREATE, ...EDIT_TOOLS].sort();
const coursesOf = (world: DraftWorld, org: string) =>
  world.db.select().from(schema.courses).where(eq(schema.courses.organisationId, org));
const scopesOf = async ({ app }: DraftWorld) =>
  (await request(app).get(METADATA).expect(200)).body.scopes_supported;

type Sent = Awaited<ReturnType<Assistant['send']>>;
const expectNotFound = ({ body }: Sent, name: string) =>
  expect(body.result, name).toMatchObject({
    isError: true,
    content: [{ text: expect.stringContaining(`Tool ${name} not found`) }],
  });
const expectAsked = ({ status, headers }: Sent, name: string) => {
  expect(status, name).toBe(403);
  expect(headers['www-authenticate'], name).toContain(`scope="${NEW_GRANT}"`);
};

/** Calls each of the seven by its name and expects a refusal that leaves the course as it was. */
async function expectNoneWorks(
  world: DraftWorld,
  assistant: Assistant,
  expectRefused = expectNotFound,
): Promise<void> {
  const draft = await world.draft();
  const before = await assistant.read(draft.courseId);
  const pageOf = () =>
    world.db.select().from(schema.lessonPages).where(eq(schema.lessonPages.id, draft.pageId));
  const page = await pageOf();
  for (const [name, args] of await callsOn(assistant, draft)) {
    expectRefused(await assistant.send(name, args), name);
  }
  expect(await assistant.read(draft.courseId)).toEqual(before);
  expect(await pageOf()).toEqual(page);
}

describe('a person who agreed to new drafts only (the old grant)', () => {
  it('old grant: lists no tool that changes a draft', async () => {
    const old = await w.assistantOf(w.org, { scope: OLD_GRANT });
    expect(await changing(old)).toEqual([CREATE]);
  });

  it('old grant: calling one of them by name is refused and nothing is changed', async () => {
    const old = await w.assistantOf(w.org, { scope: OLD_GRANT });
    await expectNoneWorks(w, old, expectAsked);
  });

  it('old grant: still creates a draft', async () => {
    const org = await seedOrganisation(w.db);
    const old = await w.assistantOf(org, { scope: OLD_GRANT });
    expect(await old.call(CREATE, { title: 'Ladders' })).toMatchObject({ failed: false });
    expect(await coursesOf(w, org)).toMatchObject([{ title: 'Ladders', published: false }]);
  });
});

describe('a person who agreed to changes too (the new grant)', () => {
  it('new grant: lists the tools that change a draft, and calls each of them', async () => {
    const now = await w.assistantOf(w.org, { scope: NEW_GRANT });
    expect(await changing(now)).toEqual(ALL);
    for (const which of EDIT_TOOLS.keys()) {
      const draft = await w.draft();
      const before = await colleague.read(draft.courseId);
      const [name, args] = (await callsOn(colleague, draft))[which]!;
      expect(await now.call(name, args), name).toMatchObject({ failed: false });
      expect(await colleague.read(draft.courseId), name).not.toEqual(before);
    }
  });

  it('may agree to changes alone, and then makes no new draft', async () => {
    const org = await seedOrganisation(w.db);
    const editor = await w.assistantOf(org, { scope: 'mcp:read mcp:edit' });
    expect(await changing(editor)).toEqual([...EDIT_TOOLS].sort());
    expectAsked(await editor.send(CREATE, { title: 'Never' }), CREATE);
    expect(await coursesOf(w, org)).toEqual([]);
  });
});

describe('an installation that turned on new drafts only', () => {
  it('asks nobody for changes, and offers and does none, even with a token that has them', async () => {
    const world = await openDraftWorld({ writes: true, edits: false });
    expect(await scopesOf(world)).toEqual(['mcp:read', 'mcp:write']);
    const other = await world.assistantOf(world.org, { scope: NEW_GRANT });
    expect(await changing(other)).toEqual([CREATE]);
    await expectNoneWorks(world, other);
    expect(await other.call(CREATE, { title: 'Ladders' })).toMatchObject({ failed: false });
    await world.close();
  });

  it('that turned on changes without new drafts has neither', async () => {
    const world = await openDraftWorld({ writes: false, edits: true });
    expect(await scopesOf(world)).toEqual(['mcp:read']);
    const other = await world.assistantOf(world.org, { scope: NEW_GRANT });
    expect(await changing(other)).toEqual([]);
    await expectNoneWorks(world, other);
    await world.close();
  });

  it('asks for both once both are on', async () => {
    expect(await scopesOf(w)).toEqual(['mcp:read', 'mcp:write', 'mcp:edit']);
  });
});
