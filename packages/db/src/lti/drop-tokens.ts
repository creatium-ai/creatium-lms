import { eq } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { ltiAccessTokens } from '../schema.js';

/** Ends the access a tool was given. It can ask for more only by proving itself again. */
export async function dropTokens(tx: Transaction, toolId: string): Promise<void> {
  await tx.delete(ltiAccessTokens).where(eq(ltiAccessTokens.toolId, toolId));
}
