import { type Transaction } from '../audit.js';
import { type AuditPartyStatus } from './types.js';

export interface Named {
  name: string | null;
  status: AuditPartyStatus;
}
/** Names the records of one kind, by id. */
export type Lookup = (
  tx: Transaction,
  organisationId: string,
  ids: string[],
) => Promise<[string, Named][]>;
