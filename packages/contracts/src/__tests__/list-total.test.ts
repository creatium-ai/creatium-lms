import { describe, expect, it } from 'vitest';
import { AuditEventsPage, AuditEventsQuery, AuditExportQuery } from '../audit.js';

const LISTS = [['the audit log', AuditEventsQuery, AuditEventsPage]] as const;

describe.each(LISTS)('the total of %s', (_name, Query, Page) => {
  const rows = { items: [], nextCursor: null };

  it('is asked for, and is not when nothing is said', () => {
    expect(Query.parse({ total: 'true' }).total).toBe(true);
    expect(Query.parse({}).total).toBeUndefined();
    expect(Query.safeParse({ total: 'yes' }).success).toBe(false);
  });

  it('may be missing, as from an older API or a count that took too long', () => {
    expect(Page.parse(rows)).toEqual(rows);
    expect(Page.parse({ ...rows, total: 0 }).total).toBe(0);
  });

  it.each([-1, 1.5, '3', null])('is never %j', (total) => {
    expect(Page.safeParse({ ...rows, total }).success).toBe(false);
  });
});

it('is no part of the file of the audit log', () => {
  expect(AuditExportQuery.safeParse({ total: 'true' }).success).toBe(false);
});
