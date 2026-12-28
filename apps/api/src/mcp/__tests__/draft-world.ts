import { CourseContentForAssistant, type McpToolGroup, type Role } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  openTestDb,
  PAGE_ITEM,
  seedCourse,
  seedItem,
  seedModule,
  seedOrganisation,
  seedPage,
} from '@open-lms/db/testing';
import { createLogger } from '@open-lms/logger';
import { captureLogs } from '@open-lms/logger/testing';
import { startIdentityProvider } from '../../__tests__/identity-provider.js';
import { giveRoleRow, seedSignedIn } from '../../__tests__/people.js';
import { assistantApp, RESOURCE } from './assistant-app.js';
import { rpc } from './mcp-client.js';

export const WEB = 'https://learn.example.test';
const EMPTY = { kind: null, contentUrl: null, completionRule: null, published: false } as const;

interface Agreed {
  role?: Role;
  /** The company's own switch for changes. */
  write?: boolean;
  /** The groups of tools the company turned off. */
  groupsOff?: McpToolGroup[];
  scope?: string;
  client?: 'lms-claude' | 'lms-chatgpt';
}

export interface Listed {
  name: string;
  description: string;
  annotations: object;
  _meta?: object;
}

export interface Answer {
  failed: boolean;
  text: string;
  /** The answer, or the error. */
  body: Record<string, unknown> & { error?: { code: string; message: string; details?: object[] } };
}

/** The app as it is started, with drafts by assistants allowed, and people who have one. */
export async function openDraftWorld({ writes = true, edits = writes } = {}) {
  const t = await openTestDb();
  const idp = await startIdentityProvider();
  const org = await seedOrganisation(t.db);
  const capture = captureLogs();
  const app = assistantApp(t.db, idp, {
    writes,
    edits,
    invites: { webOrigin: WEB },
    logger: createLogger({ service: 'api', destination: capture.stream }),
  });

  const agreeing = new Set<string>();
  async function agree(organisationId: string, write: boolean, groupsOff?: McpToolGroup[]) {
    if (!agreeing.has(organisationId)) {
      agreeing.add(organisationId);
      const on = { enabled: true, chatgpt: true, claude: true, version: 1, write, groupsOff };
      await t.db.insert(schema.mcpSettings).values({ organisationId, ...on });
    }
  }

  async function assistantOf(organisationId = org, given: Agreed = {}) {
    const { role = 'author', write = true, scope = 'mcp:read mcp:write mcp:edit' } = given;
    const azp = given.client ?? 'lms-claude';
    await agree(organisationId, write, given.groupsOff);
    const sub = crypto.randomUUID();
    const id = await seedSignedIn(t, organisationId, { externalId: sub });
    await giveRoleRow(t, organisationId, id, role);
    const token = await idp.token({ sub, aud: RESOURCE, azp, scope });
    const send = (name: string, args: object) =>
      rpc(app, token, 'tools/call', { name, arguments: args });
    const call = async (name: string, args: object): Promise<Answer> => {
      const { body } = await send(name, args);
      const { isError, content } = body.result as {
        isError?: boolean;
        content: { text: string }[];
      };
      const [{ text }] = content;
      return { failed: !!isError, text, body: text.startsWith('{') ? JSON.parse(text) : {} };
    };
    const tools = async () => {
      const { body } = await rpc(app, token, 'tools/list');
      return body.result.tools as Listed[];
    };
    const read = async (courseId: string) =>
      CourseContentForAssistant.parse((await call('get_course_content', { courseId })).body);
    return { id, send, call, tools, read };
  }

  /** A course that isn't published: two modules, with a link and a written page in the first. */
  async function draft(organisationId = org) {
    const values = { ...EMPTY, title: 'Fire safety', description: 'What to do' };
    const courseId = await seedCourse(t.db, organisationId, values);
    const course = { organisationId, courseId };
    const first = await seedModule(t.db, course, 0, 'Before');
    const second = await seedModule(t.db, course, 1, 'After');
    const { pageId, pictureId } = await seedPage(t.db, organisationId, 'Stay calm');
    const link = await seedItem(t.db, first, 0, { title: 'The plan', description: 'Two minutes' });
    const page = await seedItem(t.db, first, 1, { ...PAGE_ITEM, pageId });
    return { courseId, first: first.id, second: second.id, link, page, pageId, pictureId };
  }

  const close = async () => {
    await idp.close();
    await t.close();
  };
  return { t, db: t.db, org, app, assistantOf, draft, logLines: capture.lines, close };
}
export type DraftWorld = Awaited<ReturnType<typeof openDraftWorld>>;
export type Assistant = Awaited<ReturnType<DraftWorld['assistantOf']>>;
