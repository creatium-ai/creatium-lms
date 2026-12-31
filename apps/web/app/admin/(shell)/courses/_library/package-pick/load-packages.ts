import { pageLms } from '../../../../../_lms/page-lms';
import { findPackages } from './find-packages';
import type { LoadPackagePage } from './package-pages';

function checkPage(companyId: string, signal: AbortSignal): void {
  signal.throwIfAborted();
  if (pageLms() !== companyId) {
    throw new Error('Reload this page to continue in the current company.');
  }
}

/** Keep cancellation in the browser and send only the question to the server. */
export function loadPackagesFor(companyId: string): LoadPackagePage {
  return async (question, signal) => {
    checkPage(companyId, signal);
    const answer = await findPackages({ ...question, companyId });
    checkPage(companyId, signal);
    if (answer.kind !== 'found') {
      throw new Error('Packages could not be loaded.');
    }
    return { items: answer.items, next: answer.next };
  };
}
