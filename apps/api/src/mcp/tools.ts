import { z, type ZodRawShape } from 'zod';
import { type Principal } from '../auth/principal.js';
import { allows, type RouteTool, type Sources } from '../http/route.js';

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

/**
 * The tools this person may call, by the same access rule the route applies. One that writes also
 * needs the assistant to be allowed to.
 */
export const toolsFor = (principal: Principal, tools: readonly PreparedTool[]): PreparedTool[] =>
  tools.filter(
    ({ route }) =>
      allows(route.access, principal) &&
      (!(route.mcp.writes || route.mcp.forWriting) || principal.assistant?.mayWrite === true),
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
