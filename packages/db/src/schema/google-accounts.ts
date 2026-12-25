import { pgTable, text, timestamp } from 'drizzle-orm/pg-core';

/**
 * Which sign-in account a Google account opens. Google's own id for it never changes and is never
 * given to anyone else, but its address can be. One Google account opens one account and the other
 * way round. No token of Google's is kept.
 */
export const googleAccounts = pgTable('google_accounts', {
  /** Google's `sub`. */
  googleId: text('google_id').primaryKey(),
  /** The id of the account on the sign-in server. */
  subject: text('subject').notNull().unique(),
  /**
   * A digest of the address the account had then. If an administrator gives the account another
   * address, it may be somebody else's by now, and Google has to prove the new one.
   */
  emailHash: text('email_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
