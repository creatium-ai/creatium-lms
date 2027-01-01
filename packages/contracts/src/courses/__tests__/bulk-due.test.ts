import { describe, expect, it } from 'vitest';
import { BULK_DUE_LIMITS, BulkDueBody, BulkDueCheckBody } from '../bulk-due.js';

const due = { kind: 'none' };
const id = () => crypto.randomUUID();
const takes = (who: unknown) => BulkDueCheckBody.safeParse({ due, who }).success;

describe('who gets another due date', () => {
  it('is people one by one, or what a filter of the list leaves', () => {
    expect(takes({ people: [id()] })).toBe(true);
    expect(takes({ status: 'late', groupId: id() })).toBe(true);
    expect(takes({ people: [id()], status: 'late' })).toBe(false);
    expect(takes({ status: 'all', groupId: id(), unitId: id() })).toBe(false);
  });

  it('is somebody, and no more than one request may name', () => {
    expect(takes({ people: [] })).toBe(false);
    expect(takes({ people: Array.from({ length: BULK_DUE_LIMITS.people }, id) })).toBe(true);
    expect(takes({ people: Array.from({ length: BULK_DUE_LIMITS.people + 1 }, id) })).toBe(false);
  });

  it('is saved only with the key of a check', () => {
    expect(BulkDueBody.safeParse({ due, who: { status: 'all' } }).success).toBe(false);
  });
});
