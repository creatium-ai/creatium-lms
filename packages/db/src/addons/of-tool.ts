import { eq } from 'drizzle-orm';
import { type LtiToolField } from '../audit-lti.js';
import { type Transaction } from '../audit.js';
import { ltiAddons } from '../schema.js';

/** What the file of an add-on gives. Nobody changes it by hand: the list of the server is about it. */
const FROM_FILE: readonly LtiToolField[] = [
  'loginUrl',
  'redirectUris',
  'jwksUrl',
  'publicJwk',
  'targetLinkUri',
  'deepLinkUrl',
];

export async function isFixedByFile(
  tx: Transaction,
  toolId: string,
  changed: readonly LtiToolField[],
): Promise<boolean> {
  if (!changed.some((field) => FROM_FILE.includes(field))) {
    return false;
  }
  const [addon] = await tx
    .select({ toolId: ltiAddons.toolId })
    .from(ltiAddons)
    .where(eq(ltiAddons.toolId, toolId));
  return addon !== undefined;
}

/** So that the add-on can be added again. The tool keeps its row for the grades. */
export async function forgetAddon(tx: Transaction, toolId: string): Promise<void> {
  await tx.delete(ltiAddons).where(eq(ltiAddons.toolId, toolId));
}
