import { type Request, type Response } from 'express';
import { listLtiLineItems, type LineItemRow, type ToolAccess } from '@open-lms/db';
import { lti } from '@open-lms/standards';
import { z } from 'zod';
import { decodeCursor, encodeCursor } from '../http/cursor.js';
import { EnrolmentListKey } from '../routes/course-shapes.js';
import { type LtiContext } from './context.js';
import { UUID } from './http.js';

const DEFAULT_LIMIT = 100;
/** The tool's filters, and where a page starts, which only an address given out here says. */
const ListQuery = lti.LineItemQuery.extend({ cursor: z.string().max(4096).optional() });
type ListQuery = z.infer<typeof ListQuery>;

export function lineItemOf(ctx: LtiContext, row: LineItemRow) {
  return {
    id: `${ctx.settings.publicUrl}/lti/line-items/${row.id}`,
    label: row.label,
    scoreMaximum: row.scoreMaximum,
    resourceLinkId: row.resourceLinkId,
  };
}

// AGS 2.0 has the tool use this address as it is, so it repeats what was asked for.
function nextPage(ctx: LtiContext, contextId: string, query: ListQuery, last: object): string {
  const { limit, resource_link_id: resourceLinkId } = query;
  const search = new URLSearchParams({
    ...(resourceLinkId === undefined ? {} : { resource_link_id: resourceLinkId }),
    ...(limit === undefined ? {} : { limit: String(limit) }),
    cursor: encodeCursor(last),
  });
  return `<${ctx.settings.publicUrl}/lti/contexts/${contextId}/line-items?${search}>; rel="next"`;
}

/**
 * The tool's score columns in one course, a page at a time. The container is the context's: the
 * course. This platform keeps one line item for each lesson that opens the tool, or one for a
 * course that is the tool, and no resource ids or tags on them.
 */
export async function listItems(
  ctx: LtiContext,
  access: ToolAccess,
  req: Request,
  res: Response,
): Promise<void> {
  const query = ListQuery.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: 'invalid_request' });
    return;
  }
  const contextId = req.params.contextId as string;
  const { resource_link_id: resourceLinkId, resource_id: resourceId, tag, cursor } = query.data;
  const limit = query.data.limit ?? DEFAULT_LIMIT;
  const after = decodeCursor(EnrolmentListKey, cursor);
  const none = !UUID.test(contextId) || resourceId || tag;
  const filter = { contextId, resourceLinkId, after, limit: limit + 1 };
  const found = none ? [] : await listLtiLineItems(ctx.db(), access, filter);
  const rows = found.slice(0, limit);
  const last = rows.at(-1);
  if (last && found.length > limit) {
    res.set('Link', nextPage(ctx, contextId, query.data, { at: last.at, id: last.id }));
  }
  res.type(lti.MEDIA_TYPES.lineItems).send(JSON.stringify(rows.map((row) => lineItemOf(ctx, row))));
}
