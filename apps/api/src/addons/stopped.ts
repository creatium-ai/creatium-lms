import { addonStop, type Transaction } from '@open-lms/db';
import { type LtiContext } from '../lti/context.js';

/** What was asked of it or for it. */
type At = 'launch' | 'sign_in' | 'token' | 'service' | 'choice' | 'test';

interface Asked {
  tx?: Transaction;
  /** Where it is about to open. A lesson opens only at an address on the list. */
  opensAt?: string;
}

/**
 * Whether the tool is an add-on that does nothing now: an admin paused it, or its hosts are not on the
 * list of the server any more. Asked at every way in and out, so that it stops at once.
 */
export async function isStopped(
  ctx: LtiContext,
  toolId: string,
  at: At,
  { tx, opensAt }: Asked = {},
): Promise<boolean> {
  const reason = await addonStop(tx ?? ctx.db(), toolId, ctx.addonHosts, opensAt);
  if (reason) {
    ctx.log({ level: 'info', msg: 'lti add-on is stopped', toolId, at, reason });
  }
  return reason !== undefined;
}
