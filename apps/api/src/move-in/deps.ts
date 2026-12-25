import { type Arrival, type Database } from '@open-lms/db';
import { type Log } from '../http/request-context.js';
import { type AddressRules } from '../lti/tool-address.js';
import { type Mailer } from '../mail/mailer.js';
import { type SecretBox, type SecretOwner } from '../modules/secrets/secret-box.js';
import { type MediaStore } from '../storage/media-store.js';

/** What this LMS needs to fetch a company from another one. */
export interface MoveInDeps {
  db: Database;
  box: SecretBox;
  store: MediaStore;
  mailer: Mailer;
  rules: AddressRules;
  log: Log;
  /** For tests: how long the first wait is when the old LMS does not answer. */
  firstWaitMs?: number;
  /** For tests: how long the last step waits before it says so. */
  sayAfterMs?: number;
  /** For tests: how often a server says that it still copies. */
  keepEveryMs?: number;
}

type Whose = Pick<Arrival, 'organisationId' | 'origin'>;

/** The key of a move opens only for the address it was given by. */
export const keyOwner = ({ organisationId, origin }: Whose): SecretOwner => ({
  organisationId,
  provider: 'old-lms',
  secretFor: 'move',
  sentTo: origin,
});
