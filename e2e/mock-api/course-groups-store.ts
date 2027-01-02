// What the mock API keeps of the groups of each course, apart from its routes, so the lists of
// learners can read it too.
export interface Group {
  id: string;
  name: string;
  people: string[];
}
export interface GroupSet {
  id: string;
  name: string;
  groupIds: string[];
}
export interface Store {
  groups: Group[];
  sets: GroupSet[];
}

const stores = new Map<string, Store>();

export function storeOf(token: string, courseId: string): Store {
  const key = `${token} ${courseId}`;
  const store = stores.get(key) ?? { groups: [], sets: [] };
  stores.set(key, store);
  return store;
}

const isIn = (groups: Group[], userId: string): boolean =>
  groups.some(({ people }) => people.includes(userId));
export const groupsIn = ({ groups }: Store, set: GroupSet): Group[] =>
  groups.filter(({ id }) => set.groupIds.includes(id));

/** Who is in the group or the set asked for. Null for one the course does not have. */
export function inCourseGroup(
  token: string,
  courseId: string,
  asked: { groupId: string | null; setId: string | null },
): ((userId: string) => boolean) | null {
  const store = storeOf(token, courseId);
  const set = store.sets.find(({ id }) => id === asked.setId);
  const group = store.groups.find(({ id }) => id === asked.groupId);
  if (!set && !group) {
    return null;
  }
  const groups = set ? groupsIn(store, set) : [group!];
  return (userId) => isIn(groups, userId);
}
