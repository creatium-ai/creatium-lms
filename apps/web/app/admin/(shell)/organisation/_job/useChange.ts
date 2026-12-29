import { useState } from 'react';
import type { ApiResult } from '../../../../_api/admin-call';

const retry = 'Could not finish. Try again.';

function conflict(paths: string[] = []) {
  if (paths.includes('body.expected')) {
    return 'Someone changed the targets. Reload before saving.';
  }
  if (paths.includes('body.expectedJobRoleId')) {
    return 'Someone changed the job title. Reload before saving.';
  }
  return paths.includes('body.jobRoleId') ? 'A sync manages this title.' : retry;
}

export function useChange() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run<T>(request: () => Promise<ApiResult<T>>, done: (value: T) => void) {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await request();
      if (result.ok) {
        done(result.data);
      } else if (result.kind === 'conflict') {
        setError(conflict(result.paths));
      } else if (result.kind === 'not_found') {
        setError('No longer available. Reload the page.');
      } else {
        setError(retry);
      }
    } catch {
      setError(retry);
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}
