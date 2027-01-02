import 'server-only';
import {
  NewSavedReportBody,
  ReportEmailBody,
  SavedReportChangesBody,
  SavedReportParams,
  SavedReportSeen,
  type SavedReport,
} from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import type { ApiFailure, ApiResult } from '../../../../../_api/admin-call';
import {
  changeReport,
  changeReportEmail,
  createReport,
  deleteReport,
} from '../../../../../_api/saved-reports';
import { REPORTS_PATH } from '../_copy';
import type { ReportReason } from '../_reasons';

export interface Refused {
  kind: 'refused';
  reason: ReportReason;
  /** The API's reference for an error, for support. */
  requestId: string | null;
}

const refused = (reason: ReportReason, requestId: string | null = null): Refused => ({
  kind: 'refused',
  reason,
  requestId,
});

const REASONS: Readonly<Record<ApiFailure['kind'], ReportReason>> = {
  signed_out: 'signed_out',
  account: 'signed_out',
  forbidden: 'not_allowed',
  not_found: 'gone',
  conflict: 'busy',
  invalid: 'failed',
  too_broad: 'failed',
  unavailable: 'unreachable',
  // The API said yes, so the change may have been made.
  unreadable: 'unreachable',
  error: 'failed',
};
const CONFLICTS: Readonly<Record<string, ReportReason>> = {
  limit: 'full',
  sharedLimit: 'full_shared',
  emailLimit: 'full_emails',
  choice: 'no_such_choice',
  'body.revision': 'moved',
  'body.key': 'made_otherwise',
};

function whyNot(failure: ApiFailure): Refused {
  const paths = 'paths' in failure ? (failure.paths ?? []) : [];
  const named = failure.kind === 'conflict' ? paths.flatMap((path) => CONFLICTS[path] ?? []) : [];
  const requestId = failure.kind === 'error' ? failure.requestId : null;
  return refused(named[0] ?? REASONS[failure.kind], requestId);
}

function send(id: unknown, input: unknown): Promise<ApiResult<SavedReport>> | null {
  if (id === null) {
    const body = NewSavedReportBody.safeParse(input);
    return body.success ? createReport(body.data) : null;
  }
  const params = SavedReportParams.safeParse({ id });
  const body = SavedReportChangesBody.safeParse(input);
  return params.success && body.success ? changeReport(params.data.id, body.data) : null;
}

type Saved = { kind: 'saved'; report: SavedReport } | Refused;

function savedOr(answer: ApiResult<SavedReport> | null): Saved {
  if (answer === null) {
    return refused('failed');
  }
  if (!answer.ok) {
    return whyNot(answer);
  }
  revalidatePath(REPORTS_PATH, 'layout');
  return { kind: 'saved', report: answer.data };
}

/** Makes a report, without an `id`, or changes one. */
export const saveReport = async (id: unknown, input: unknown): Promise<Saved> =>
  savedOr(await send(id, input));

/** Sends a report to this person by email, every week or month, or stops it. */
export async function emailReport(id: unknown, every: unknown): Promise<Saved> {
  const params = SavedReportParams.safeParse({ id });
  const body = ReportEmailBody.safeParse({ every });
  const isAsked = params.success && body.success;
  return savedOr(isAsked ? await changeReportEmail(params.data.id, body.data) : null);
}

/** Deletes a report as it was shown. */
export async function removeReport(
  id: unknown,
  revision: unknown,
): Promise<{ kind: 'deleted' } | Refused> {
  const params = SavedReportParams.safeParse({ id });
  const seen = SavedReportSeen.safeParse({ revision: String(revision) });
  if (!params.success || !seen.success) {
    return refused('failed');
  }
  const answer = await deleteReport(params.data.id, seen.data.revision);
  if (!answer.ok) {
    return whyNot(answer);
  }
  revalidatePath(REPORTS_PATH, 'layout');
  return { kind: 'deleted' };
}
