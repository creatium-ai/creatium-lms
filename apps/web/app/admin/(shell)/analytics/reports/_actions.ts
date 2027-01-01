'use server';

import type { SavedReport } from '@open-lms/contracts';
import { emailReport, removeReport, saveReport, type Refused } from './_state/save';

export type SaveResult = { kind: 'saved'; report: SavedReport } | Refused;
export type EmailResult = SaveResult;
export type DeleteResult = { kind: 'deleted' } | Refused;

// Server actions, so Next.js checks that a call comes from this site before it runs. What comes
// is read again as untrusted input by the function it is handed to.
export async function saveReportAction(id: unknown, input: unknown): Promise<SaveResult> {
  return saveReport(id, input);
}

export async function deleteReportAction(id: unknown, revision: unknown): Promise<DeleteResult> {
  return removeReport(id, revision);
}

export async function emailReportAction(id: unknown, every: unknown): Promise<EmailResult> {
  return emailReport(id, every);
}
