import { type Request, type Response, type Router } from 'express';
import { readLtiRoster, type RosterPage, type ToolAccess } from '@open-lms/db';
import { lti } from '@open-lms/standards';
import { z } from 'zod';
import { decodeCursor, encodeCursor } from '../http/cursor.js';
import { requestIdOf, requestLog } from '../http/request-context.js';
import { personFor } from './claims.js';
import { type LtiContext } from './context.js';
import { UUID } from './http.js';
import { accessOf, requireScope } from './tool-access.js';

// However many it asks for, a tool gets this many at a time.
const MAX_PAGE = 100;
/** The tool's filters, and where a page starts, which only an address given out here says. */
const PageQuery = lti.RosterQuery.extend({ cursor: z.string().max(4096).optional() });
type PageQuery = z.infer<typeof PageQuery>;
// An enrolment's id: an address is kept in logs, so it names nobody.
const PageEnd = z.strictObject({ id: z.guid() });

/** Where the people of a course are read, as the launch tells the tool. */
export const rosterAddress = (publicUrl: string, courseId: string): string =>
  `${publicUrl}/lti/contexts/${courseId}/memberships`;

// The tool uses this address as it is, so it repeats what was asked for.
function nextPage(address: string, { role, rlid, limit }: PageQuery, id: string): string {
  const search = new URLSearchParams({
    ...(role === undefined ? {} : { role }),
    ...(rlid === undefined ? {} : { rlid }),
    ...(limit === undefined ? {} : { limit: String(limit) }),
    cursor: encodeCursor({ id }),
  });
  return `<${address}?${search}>; rel="next"`;
}

type Found = Extract<RosterPage, { status: 'found' }>;

/** Names, and an email address only where the admin chose that too. */
function membersOf(ctx: LtiContext, { roster, people }: Found): lti.RosterMember[] {
  const allowedFields = roster === 'emails' ? (['name', 'email'] as const) : (['name'] as const);
  return people.map(({ subject, ...person }) => ({
    subject,
    person: personFor({ ...person, allowedFields }, ctx.installMode),
  }));
}

const REFUSED = {
  off: [403, 'This tool may not read who is in a course. An admin of the LMS can allow it.'],
  not_found: [404, 'not_found'],
} as const;

interface Asked {
  access: ToolAccess;
  courseId: string;
  query: PageQuery;
}

function refuse(ctx: LtiContext, res: Response, asked: Asked, why: keyof typeof REFUSED): void {
  const { toolId, organisationId } = asked.access;
  const line = { level: 'info', msg: 'lti roster refused', reason: why } as const;
  requestLog(ctx.log, res)({ ...line, toolId, organisationId });
  const [status, error] = REFUSED[why];
  res.status(status).json({ error });
}

function answer(ctx: LtiContext, res: Response, asked: Asked, found: Found): void {
  const { access, courseId, query } = asked;
  const address = rosterAddress(ctx.settings.publicUrl, courseId);
  const members = lti.asksForLearners(query.role) ? membersOf(ctx, found) : [];
  if (found.next && members.length > 0) {
    res.set('Link', nextPage(address, query, found.next));
  }
  const { toolId, organisationId } = access;
  const line = { level: 'info', msg: 'lti roster read', people: members.length } as const;
  requestLog(ctx.log, res)({ ...line, toolId, organisationId, courseId });
  const context = { id: courseId, title: found.title };
  res
    .set('Cache-Control', 'no-store')
    .type(lti.MEDIA_TYPES.roster)
    .send(JSON.stringify(lti.membershipContainer(address, context, members)));
}

async function listMembers(ctx: LtiContext, req: Request, res: Response): Promise<void> {
  const access = accessOf(res);
  if (!ctx.rosterLimit(access.toolId)) {
    res.set('Retry-After', '60').status(429).json({ error: 'too_many_requests' });
    return;
  }
  const query = PageQuery.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: 'invalid_request' });
    return;
  }
  const courseId = req.params.contextId as string;
  const asked = { access, courseId, query: query.data };
  // An install that sends nothing about people out does not do so here either.
  if (ctx.installMode !== 'connected') {
    return refuse(ctx, res, asked, 'off');
  }
  if (!UUID.test(courseId)) {
    return refuse(ctx, res, asked, 'not_found');
  }
  const page = await readLtiRoster(ctx.db(), access, {
    courseId: courseId.toLowerCase(),
    resourceLinkId: query.data.rlid,
    after: decodeCursor(PageEnd, query.data.cursor)?.id,
    limit: Math.min(query.data.limit ?? MAX_PAGE, MAX_PAGE),
    requestId: requestIdOf(res),
  });
  if (page.status === 'found') {
    return answer(ctx, res, asked, page);
  }
  refuse(ctx, res, asked, page.status);
}

/** Names and Role Provisioning Services 2.0: who is in a course this tool is used in. */
export function registerRosterEndpoint(router: Router, ctx: () => LtiContext): void {
  const mayRead = requireScope(ctx, [lti.ROSTER_SCOPE]);
  router.get('/contexts/:contextId/memberships', mayRead, (req, res) =>
    listMembers(ctx(), req, res),
  );
}
