import { z } from 'zod';
import { AskTotal, ListTotal } from './list-total.js';
import { AuditAction } from './audit-actions.js';
import { isTime, laterThan } from './audit-time.js';

export * from './audit-actions.js';
export { isCursorTime, laterThan } from './audit-time.js';

export const AUDIT_ACTOR_TYPES = ['person', 'scim_token'] as const;
export const AUDIT_SUBJECT_TYPES = [
  'person',
  'group',
  'group_role_mapping',
  'scim_token',
  'course',
  'lesson_file',
  'library_item',
  'question',
  'lti_tool',
  'lti_platform_key',
  'learning_path',
  'skill',
  'unit',
  'job_role',
  'notification',
  'notification_group',
  'own_field',
  'company_policy',
  'saved_report',
  'calendar_event',
  'badge',
  'connector',
  'connector_app',
  'ai_provider',
  'video',
  'organisation',
] as const;
export const AUDIT_PARTY_STATUSES = [
  'invited',
  'active',
  'deactivated',
  'removed',
  'revoked',
  'deleted',
  'unknown',
] as const;

export const AUDIT_LIMITS = {
  pageSize: 100,
  defaultPageSize: 50,
  actions: 30,
  cursor: 512,
  /** The most records one CSV file holds; a longer search is refused, never cut short. */
  exportRows: 10_000,
} as const;

// A bare `+` in a query string arrives as a space; nothing else puts a space before an offset.
export const AuditTime = z
  .string()
  .transform((text) => text.replace(/ (\d{2}:\d{2})$/, '+$1'))
  .refine(isTime, {
    message: 'A date and time from 1970 on, with an offset, such as 2026-12-01T09:00:00Z',
  });

const Id = z.guid().toLowerCase();

const Actions = z
  .preprocess((value) => (typeof value === 'string' ? [value] : value), z.array(AuditAction))
  .pipe(z.array(AuditAction).min(1).max(AUDIT_LIMITS.actions))
  .transform((actions) => [...new Set(actions)]);

const FILTERS = {
  actorType: z.enum(AUDIT_ACTOR_TYPES).optional(),
  actorId: Id.optional(),
  subjectType: z.enum(AUDIT_SUBJECT_TYPES).optional(),
  subjectId: Id.optional(),
  action: Actions.optional(),
  from: AuditTime.optional(),
  to: AuditTime.optional(),
};

interface Range {
  from?: string;
  to?: string;
}
interface Pairs extends Range {
  subjectType?: string;
  subjectId?: string;
}

/** A range of time runs forward. Either end can be left out. */
export function endsAfterStart({ from, to }: Range, ctx: z.RefinementCtx): void {
  // A bad end has its own issue already; comparing it would throw.
  const bothTimes = from !== undefined && to !== undefined && isTime(from) && isTime(to);
  if (bothTimes && !laterThan(to, from)) {
    ctx.addIssue({ code: 'custom', path: ['to'], message: 'The end must be after the start' });
  }
}

function checkPairs(query: Pairs, ctx: z.RefinementCtx): void {
  if ((query.subjectType === undefined) !== (query.subjectId === undefined)) {
    const missing = query.subjectType === undefined ? 'subjectType' : 'subjectId';
    ctx.addIssue({ code: 'custom', path: [missing], message: 'Give a subject type and id' });
  }
  endsAfterStart(query, ctx);
}

export const AuditEventsQuery = z
  .strictObject({
    ...FILTERS,
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(AUDIT_LIMITS.pageSize)
      .default(AUDIT_LIMITS.defaultPageSize),
    cursor: z.string().min(1).max(AUDIT_LIMITS.cursor).optional(),
    total: AskTotal,
  })
  .superRefine(checkPairs);
export type AuditEventsQuery = z.infer<typeof AuditEventsQuery>;

/** What a CSV file of the log is narrowed by: the list's own filters, without its pages. */
export const AuditExportQuery = z.strictObject(FILTERS).superRefine(checkPairs);
export type AuditExportQuery = z.infer<typeof AuditExportQuery>;

/**
 * Who did it, or what it was done to, named as it is today. `deleted`: no such row any more, so a
 * course, a learning path, a unit, a group or a field of the company's own has the name it was
 * deleted with, and the rest none.
 * `unknown`: a kind of party this version cannot look up.
 */
export const AuditParty = z.object({
  type: z.string(),
  id: z.guid(),
  name: z.string().nullable(),
  status: z.enum(AUDIT_PARTY_STATUSES),
});
export type AuditParty = z.infer<typeof AuditParty>;

export const AuditEvent = z.object({
  id: z.guid(),
  /** UTC, to the microsecond. */
  at: z.string(),
  /** The AI assistant the person made the change through. Left out when they made it themselves. */
  via: z.string().optional(),
  /** A string, not the list above: a row a newer version wrote still lists. */
  action: z.string(),
  actor: AuditParty.nullable(),
  subject: AuditParty,
  /** Where a change to a person was made: the course they were enrolled in, or the group. */
  within: AuditParty.optional(),
  /**
   * Names of changed fields, a role, a status, a kind or a file type, ids of things, and counts as
   * text. A mapping over the whole organisation has `organisation` as its unit. Some deletions keep a name.
   * Notification changes keep the title.
   */
  details: z.record(z.string(), z.union([z.string(), z.array(z.string())])),
  requestId: z.string().nullable(),
});
export type AuditEvent = z.infer<typeof AuditEvent>;

export const AuditEventsPage = z.object({
  items: z.array(AuditEvent),
  nextCursor: z.string().nullable(),
  total: ListTotal,
});
export type AuditEventsPage = z.infer<typeof AuditEventsPage>;
