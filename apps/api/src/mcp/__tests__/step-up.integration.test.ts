import { extractWWWAuthenticateParams } from '@modelcontextprotocol/sdk/client/auth.js';
import { seedOrganisation } from '@open-lms/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CATALOG } from '../catalog.js';
import { openDraftWorld, type Assistant, type DraftWorld } from './draft-world.js';

// Someone who connected while assistants could only read, in a company that now lets them write.
const READS = { scope: 'openid mcp:read' };
const METADATA = 'https://learn.example.test/.well-known/oauth-protected-resource/mcp';
const NEW = { title: 'Never' };

let w: DraftWorld;
let claude: Assistant;
let chatgpt: Assistant;
beforeAll(async () => {
  w = await openDraftWorld();
  claude = await w.assistantOf(w.org, READS);
  chatgpt = await w.assistantOf(w.org, { ...READS, client: 'lms-chatgpt' });
});
afterAll(() => w.close());

const coursesNow = async () =>
  (await (await w.assistantOf()).call('list_courses_i_manage', {})).text;

describe('a connection that was made for reading only', () => {
  it('lists what it could change, so the assistant can ask for it', async () => {
    const names = (await claude.tools()).map(({ name }) => name);
    expect(names).toContain('create_draft_course');
    expect(names).toContain('update_page_lesson');
  });

  it('tells Claude with the answer of the MCP specification', async () => {
    const res = await claude.send('create_draft_course', NEW);
    expect(res.status).toBe(403);
    const told = extractWWWAuthenticateParams(
      new Response(null, {
        status: 403,
        headers: { 'WWW-Authenticate': res.headers['www-authenticate'] },
      }),
    );
    expect(told).toEqual({
      error: 'insufficient_scope',
      scope: 'mcp:read mcp:write',
      resourceMetadataUrl: new URL(METADATA),
    });
    expect(res.body.error.message).toBe(
      'This connection may only read. To allow changes to draft courses, connect again in Claude.',
    );
  });

  it('tells ChatGPT in the answer of the tool, where it looks', async () => {
    const { status, body } = await chatgpt.send('create_draft_course', NEW);
    expect(status).toBe(200);
    expect(body.result.isError).toBe(true);
    expect(body.result.content[0].text).toContain('connect again in ChatGPT');
    const [asked] = body.result._meta['mcp/www_authenticate'];
    expect(asked).toContain('error="insufficient_scope"');
    expect(asked).toContain('error_description="This connection may only read.');
    expect(asked).toContain(`resource_metadata="${METADATA}"`);
  });

  it('changes nothing, whichever tool is called', async () => {
    const before = await coursesNow();
    const draft = await w.draft();
    const own = await w.assistantOf();
    const { revision } = await own.read(draft.courseId);
    for (const one of [claude, chatgpt]) {
      await one.send('create_draft_course', NEW);
      await one.send('add_module', { courseId: draft.courseId, revision, title: 'Never' });
    }
    expect((await own.read(draft.courseId)).revision).toBe(revision);
    expect(await coursesNow()).not.toContain('Never');
    expect(before).not.toContain('Never');
  });

  it('still reads', async () => {
    const { courseId } = await w.draft();
    expect((await claude.read(courseId)).title).toBe('Fire safety');
  });

  it('logs the tool and the assistant, and nothing that was sent', async () => {
    await claude.send('create_draft_course', { title: 'A private title' });
    const line = w.logLines().findLast(({ msg }) => msg === 'mcp tool call');
    expect(line).toMatchObject({
      tool: 'create_draft_course',
      status: 403,
      code: 'insufficient_scope',
      assistant: 'claude',
      userId: claude.id,
    });
    expect(JSON.stringify(w.logLines())).not.toContain('A private title');
  });
});

describe('someone whose own agreement is not all that is missing', () => {
  const WRITES = Object.entries(CATALOG)
    .filter(([, { does }]) => does === 'changes')
    .map(([name]) => name);

  it.each([
    ['their role does not allow it', { ...READS, role: 'manager' as const }],
    ['their company does not allow it', { ...READS, write: false }],
    [
      'their company turned off the tools for courses',
      { ...READS, groupsOff: ['courses' as const] },
    ],
  ])(
    'sees no tool that changes something, and finds none by name, when %s',
    async (_why, given) => {
      const org = await seedOrganisation(w.db);
      for (const client of ['lms-claude', 'lms-chatgpt'] as const) {
        const other = await w.assistantOf(org, { ...given, client });
        const names = (await other.tools()).map(({ name }) => name);
        expect(names).toContain('list_my_courses');
        expect(names.filter((name) => WRITES.includes(name))).toEqual([]);
        for (const name of WRITES) {
          const { status, headers, body } = await other.send(name, NEW);
          expect({ status, asked: headers['www-authenticate'] }).toEqual({ status: 200 });
          expect(body.result.content[0].text).toContain(`Tool ${name} not found`);
        }
      }
    },
  );
});

describe('what each tool says it needs', () => {
  it('names the reading scope for a read and both for a change', async () => {
    const tools = await (await w.assistantOf()).tools();
    const needs = (name: string) => tools.find((one) => one.name === name)?._meta;
    const scopes = (...list: string[]) => ({
      securitySchemes: [{ type: 'oauth2', scopes: list }],
    });
    expect(needs('list_my_courses')).toEqual(scopes('mcp:read'));
    expect(needs('add_module')).toEqual(scopes('mcp:read', 'mcp:write'));
  });
});
