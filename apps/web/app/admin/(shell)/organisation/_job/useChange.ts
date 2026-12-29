import { useState } from 'react';
import type { ApiResult } from '../../../../_api/admin-call';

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
        setError(
          result.paths?.includes('body.expected')
            ? 'Someone changed the targets. Reload before saving.'
            : 'A sync manages this title.',
        );
      } else if (result.kind === 'not_found') {
        setError('No longer available. Reload the page.');
      } else {
        setError('Could not finish. Try again.');
      }
    } catch {
      setError('Could not finish. Try again.');
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}
