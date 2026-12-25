import 'server-only';
import { GroupsQuery } from '@open-lms/contracts';
import { fetchGroups } from '../../../../../_api/groups';
import { NOTHING, PICK_LIMIT, searchFor, startFor, type Found } from '../../_pick/find';
import { keptBy, MANUAL } from '../_group/rules';

export interface HandGroup {
  id: string;
  name: string;
}

const Search = GroupsQuery.shape.q.unwrap();
const Cursor = GroupsQuery.shape.cursor.unwrap();

/** A page of the groups made by hand: only those take people by hand. */
export async function findHandGroups(text: unknown, after: unknown): Promise<Found<HandGroup>> {
  const search = searchFor(Search, text);
  if (search === null) {
    return NOTHING;
  }
  const start = startFor(Cursor, after);
  if (start === null) {
    return { kind: 'failed' };
  }
  const page = { source: MANUAL, limit: String(PICK_LIMIT) };
  const answer = await fetchGroups(
    new URLSearchParams({ ...search, ...start, ...page }).toString(),
  );
  if (!answer.ok) {
    return { kind: 'failed' };
  }
  // An API from before `source` sends the synced ones too.
  const items = answer.data.items
    .filter(({ source }) => keptBy(source) === 'hand')
    .map(({ id, name }) => ({ id, name }));
  return { kind: 'found', items, next: answer.data.nextCursor };
}
