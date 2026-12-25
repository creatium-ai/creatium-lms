import 'server-only';
import type { AuditEvent } from '@open-lms/contracts';
import { fetchScimTokens } from '../../../../../_api/scim-tokens';
import { isUnnamedConnection, type ConnectionTimes } from '../_copy/party';

/** When the directory connections with no name in these records were made: a record does not say. */
export async function connectionTimesOf(records: readonly AuditEvent[]): Promise<ConnectionTimes> {
  const parties = records.flatMap(({ actor, subject }) => [actor, subject]);
  if (!parties.some(isUnnamedConnection)) {
    return {};
  }
  const tokens = await fetchScimTokens();
  return tokens.ok
    ? Object.fromEntries(tokens.data.items.map(({ id, createdAt }) => [id, createdAt]))
    : {};
}
