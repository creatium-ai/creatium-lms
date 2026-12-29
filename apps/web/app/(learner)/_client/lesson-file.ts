import { pageLms } from '../../_lms/page-lms';
import { forLms } from '../../_lms/page-param';

const TIMEOUT_MS = 12_000;
const CONFLICT = 409;

/**
 * Where the file of a lesson is. A frame, a link and a download send no header of ours, so the
 * address names the LMS, and the file the lesson was opened with: it may have another by now.
 */
export function fileAddress(at: string, fileId: string, download = false): string {
  const query = `fileId=${fileId}${download ? '&download=true' : ''}`;
  return forLms(`/learner-api/me/courses/${at}/file?${query}`, pageLms());
}

export type FileThere = 'there' | 'replaced' | 'failed';

/** Whether that file can be had: a frame and a download cannot say why one does not come. */
export async function lookAtFile(address: string): Promise<FileThere> {
  try {
    const { ok, status } = await fetch(address, {
      method: 'HEAD',
      credentials: 'same-origin',
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (ok) {
      return 'there';
    }
    return status === CONFLICT ? 'replaced' : 'failed';
  } catch {
    return 'failed';
  }
}
