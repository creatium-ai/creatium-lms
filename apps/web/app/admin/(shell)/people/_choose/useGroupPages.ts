import { useCursorPages } from '../_pick/useCursorPages';
import { findHandGroupsAction } from '../groups/_actions/actions';

/** Uses the shared cursor adapter for groups that can be changed by hand. */
export function useGroupPages(): ReturnType<typeof useCursorPages> {
  return useCursorPages(findHandGroupsAction, ({ id, name }) => ({ value: id, label: name }));
}
