import 'server-only';
import { CourseBackupSettingsBody, type CourseBackupSettings } from '@open-lms/contracts';
import type { ApiFailure } from '../../../../_api/admin-call';
import { changeBackupSettings } from '../../../../_api/course-backups';
import type { ChangeReason } from '../sign-in/_copy/reasons';

export type SaveResult =
  | { kind: 'saved'; settings: CourseBackupSettings }
  | {
      kind: 'refused';
      reason: ChangeReason;
      /** The API's reference for an error, for support. */
      requestId: string | null;
    };

const REASONS: Readonly<Partial<Record<ApiFailure['kind'], ChangeReason>>> = {
  signed_out: 'signed_out',
  account: 'signed_out',
  forbidden: 'not_allowed',
  unavailable: 'unreachable',
  // The API said yes, so the change may have been made.
  unreadable: 'unreachable',
};

/** The input is read as untrusted, like any server action's. */
export async function saveBackups(input: unknown): Promise<SaveResult> {
  const body = CourseBackupSettingsBody.safeParse(input);
  if (!body.success) {
    return { kind: 'refused', reason: 'failed', requestId: null };
  }
  const answer = await changeBackupSettings(body.data);
  if (answer.ok) {
    return { kind: 'saved', settings: answer.data };
  }
  const requestId = answer.kind === 'error' ? answer.requestId : null;
  return { kind: 'refused', reason: REASONS[answer.kind] ?? 'failed', requestId };
}
