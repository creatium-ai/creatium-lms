'use server';

import { applyBulkDue, checkBulkDue, type BulkCheckResult, type BulkSaveResult } from './bulk-due';

// The server functions a page calls for one due date of many people.

export async function checkBulkDueAction(
  courseId: unknown,
  change: unknown,
): Promise<BulkCheckResult> {
  return checkBulkDue(courseId, change);
}

export async function applyBulkDueAction(
  courseId: unknown,
  change: unknown,
): Promise<BulkSaveResult> {
  return applyBulkDue(courseId, change);
}
