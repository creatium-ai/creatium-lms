import { isDeepStrictEqual } from 'node:util';
import {
  CourseParams,
  DraftLessonParams,
  DraftPageParams,
  GroupParams,
  ModuleParams,
  OrgUnitParams,
  PageParams,
  PersonParams,
} from '@open-lms/contracts';
import { z } from 'zod';
import { overUnits } from './access.js';

/** Offers a route to AI assistants as an MCP tool, called as the signed-in person. */
export interface McpFlag {
  /** What the assistant calls it: lower case, digits and `_`, 3 to 64 characters. */
  name: string;
  /** What the assistant reads to decide when to call it, written for the learner's benefit. */
  description: string;
  /**
   * The tool adds or changes something, so it is offered only where the installation, the
   * organisation and the person have each allowed that. Never set it on a route that publishes,
   * assigns or deletes, or that changes what learners see: an assistant works on drafts only, and
   * a person decides about them.
   * `edit`: it changes a draft that is there, maybe one of another author. A person agrees to that
   * apart from new drafts.
   */
  writes?: true | 'edit';
  /** It writes over something that was there, so the assistant can ask the person first. */
  replaces?: true;
  /** Optional projection of the route's validated response. */
  select?: (body: unknown) => unknown;
}

interface Flagged {
  method: string;
  path: string;
  access: unknown;
  mcp?: McpFlag | McpFlag[];
  params?: unknown;
  query?: unknown;
  body?: unknown;
  send?: unknown;
}

const TOOL_NAME = /^[a-z][a-z0-9_]{2,63}$/;
const PATH_PARAM = /:\w+/;

const MANAGE_COURSES = 'courses.manage';
const READ_PEOPLE = 'people.read';
const READ_PROGRESS = overUnits('progress.read');

type WithIds = Pick<Flagged, 'path' | 'access' | 'params'>;

// An assistant chooses the id it sends. So only these routes take one, each with the access and
// the id shape it was allowed with.
const READS_WITH_IDS: WithIds[] = [
  { path: '/me/courses/:courseId', access: 'signed-in', params: CourseParams },
  { path: '/courses/:courseId/content', access: MANAGE_COURSES, params: CourseParams },
  { path: '/lesson-pages/:pageId/markdown', access: MANAGE_COURSES, params: PageParams },
  { path: '/people/:id', access: overUnits(READ_PEOPLE), params: PersonParams },
  { path: '/groups/:id/members', access: READ_PEOPLE, params: GroupParams },
  { path: '/org-units/:id/members', access: overUnits(READ_PEOPLE), params: OrgUnitParams },
  { path: '/progress/courses/:courseId/learners', access: READ_PROGRESS, params: CourseParams },
  { path: '/progress/people/:id/courses', access: READ_PROGRESS, params: PersonParams },
];

const ofDrafts = (path: string, params: unknown): WithIds => ({
  path: `/courses/:courseId/draft/${path}`,
  access: MANAGE_COURSES,
  params,
});
const CHANGES_WITH_IDS: WithIds[] = [
  ofDrafts('details', CourseParams),
  ofDrafts('modules', CourseParams),
  ofDrafts('modules/:moduleId', ModuleParams),
  ofDrafts('page-lessons', CourseParams),
  ofDrafts('link-lessons', CourseParams),
  ofDrafts('lessons/:lessonId', DraftLessonParams),
  ofDrafts('pages/:pageId', DraftPageParams),
];

// The arguments of a tool are one list, so a field with the id's name would hide it.
const hidesParam = ({ path, query, body }: Flagged): boolean =>
  [query, body].some(
    (part) =>
      part !== undefined &&
      !(
        part instanceof z.ZodObject &&
        !Object.keys(part.shape).some((name) => path.split('/').includes(`:${name}`))
      ),
  );

const routesWithIds = (route: Flagged, flags: readonly McpFlag[]): WithIds[] => {
  if (route.method === 'get') {
    return READS_WITH_IDS;
  }
  // Under the scope for new drafts, a tool would change one that nobody agreed to.
  return flags.every(({ writes }) => writes === 'edit') ? CHANGES_WITH_IDS : [];
};

const mayTakeIds = (route: Flagged, flags: readonly McpFlag[]): boolean =>
  !hidesParam(route) &&
  routesWithIds(route, flags).some(
    ({ path, access, params }) =>
      route.path === path && isDeepStrictEqual(route.access, access) && route.params === params,
  );

// Reading is the default. A write has to say so, and to name the permission it needs, so that
// neither can be offered to an assistant by a slip.
function checkMethod(route: Flagged, flags: readonly McpFlag[], where: string): void {
  if (route.method === 'get') {
    if (flags.some((flag) => flag.writes)) {
      throw new Error(`${where}: a GET route cannot be a tool that writes`);
    }
    return;
  }
  if (route.method !== 'post' || !flags.every((flag) => flag.writes)) {
    throw new Error(`${where}: only GET routes, and POST routes marked writes, can be MCP tools`);
  }
  if (route.access === 'signed-in') {
    throw new Error(`${where}: a tool that writes must need a permission`);
  }
}

// Thrown while routes are declared, so a wrong flag stops the app before it serves anything.
export function checkMcpFlag(route: Flagged, declared: readonly Flagged[]): McpFlag[] {
  const { mcp } = route;
  if (!mcp) {
    return [];
  }
  const where = `${route.method.toUpperCase()} ${route.path}`;
  const flags = Array.isArray(mcp) ? mcp : [mcp];
  checkMethod(route, flags, where);
  if (route.access === 'public') {
    throw new Error(`${where}: an MCP tool needs sign-in, so it cannot be public`);
  }
  if (PATH_PARAM.test(route.path) && !mayTakeIds(route, flags)) {
    throw new Error(`${where}: unsupported MCP path param`);
  }
  if (route.send) {
    throw new Error(`${where}: an MCP tool answers with JSON only`);
  }
  const taken = new Set(declared.flatMap((r) => r.mcp ?? []).map((tool) => tool.name));
  for (const flag of flags) {
    checkName(flag, where, taken);
    taken.add(flag.name);
  }
  return flags;
}

function checkName(mcp: McpFlag, where: string, taken: Set<string>): void {
  if (!TOOL_NAME.test(mcp.name)) {
    throw new Error(`${where}: the tool name ${JSON.stringify(mcp.name)} must match ${TOOL_NAME}`);
  }
  if (taken.has(mcp.name)) {
    throw new Error(`${where}: the tool name ${mcp.name} is already used`);
  }
}
