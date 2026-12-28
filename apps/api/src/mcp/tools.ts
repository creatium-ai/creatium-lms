import { z, type ZodRawShape } from 'zod';
import { type MayChange } from '../auth/assistant-grant.js';
import { type McpFlag } from '../http/mcp-flag.js';
import { type Principal } from '../auth/principal.js';
import { allows, type RouteTool, type Sources } from '../http/route.js';
import { groupOf } from './catalog.js';

/** A flagged route with its params, query and body as one object schema: the tool's arguments. */
export interface PreparedTool {
  route: RouteTool;
  input?: z.ZodObject;
}

// The SDK lists only an object schema's fields, so anything else would offer no arguments.
function shapeOf(route: RouteTool, part: 'params' | 'query' | 'body'): ZodRawShape {
  const schema = route[part];
  if (schema === undefined) {
    return {};
  }
  if (schema instanceof z.ZodObject) {
    return schema.shape;
  }
  throw new Error(
    `${route.method.toUpperCase()} ${route.path}: an MCP tool's ${part} must be a z.object`,
  );
}

/** Worked out once when /mcp is mounted, so a schema the SDK cannot list stops the app. */
export function prepareTools(routes: readonly RouteTool[]): PreparedTool[] {
  return routes.map((route) => {
    const shape = {
      ...shapeOf(route, 'params'),
      ...shapeOf(route, 'query'),
      ...shapeOf(route, 'body'),
    };
    return { route, ...(Object.keys(shape).length > 0 && { input: z.object(shape) }) };
  });
}

/** Reading needs no more. A new draft and a change to one that is there are allowed apart. */
export const isAllowed = ({ writes }: McpFlag, may?: MayChange): boolean =>
  !writes || (writes === 'edit' ? may?.mayEdit : may?.mayWrite) === true;

/** What the person said yes to, or can still be asked for because everybody else allows it. */
const orAsk = ({ assistant }: Principal): MayChange | undefined =>
  assistant && {
    mayWrite: assistant.mayWrite || assistant.mayAsk.mayWrite,
    mayEdit: assistant.mayEdit || assistant.mayAsk.mayEdit,
  };

/** The person alone is missing for this tool: they did not agree to what it does. */
export const needsConsent = ({ assistant }: Principal, { route }: PreparedTool): boolean =>
  route.mcp.writes !== undefined && isAllowed(route.mcp, assistant?.mayAsk);

/**
 * Whether a tool is there for this person: by the route's own access rule, and its group is on.
 * One that writes also needs the assistant to be allowed to.
 */
export function isOffered(
  principal: Principal,
  { access, mcp }: RouteTool,
  may: MayChange | undefined = principal.assistant,
): boolean {
  const group = groupOf(mcp.name);
  const isOff = group !== undefined && principal.toolsOff?.includes(group) === true;
  return !isOff && isAllowed(mcp, may) && allows(access, principal);
}

/** The tools this person is offered: all that is in the list. */
export const toolsFor = (principal: Principal, tools: readonly PreparedTool[]): PreparedTool[] =>
  tools.filter(({ route }) => isOffered(principal, route));

/** Those, and the ones that answer a call by asking the person for their consent. */
export const answering = (principal: Principal, tools: readonly PreparedTool[]): PreparedTool[] =>
  tools.filter(({ route }) => isOffered(principal, route, orAsk(principal)));

/**
 * The arguments of a read as a request would send them. The SDK has already read them with the
 * route's schemas, and some of those know yes, no and a number only as text.
 */
export const asText = (args: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(args).map(([name, value]) => [
      name,
      typeof value === 'boolean' || typeof value === 'number' ? String(value) : value,
    ]),
  );

const PATH_PARAM = /:(\w+)/g;

/**
 * A call's arguments as the route reads them: those its path names are params, and the rest are
 * the body of a route that writes or the query of one that reads.
 */
export function sourcesOf(
  { method, path }: Pick<RouteTool, 'method' | 'path'>,
  args: Record<string, unknown> | undefined,
): Sources {
  const names = new Set([...path.matchAll(PATH_PARAM)].map((match) => match[1]));
  const params: Record<string, unknown> = {};
  const rest: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args ?? {})) {
    (names.has(key) ? params : rest)[key] = value;
  }
  return method === 'get' ? { params, query: rest } : { params, query: {}, toolBody: rest };
}
