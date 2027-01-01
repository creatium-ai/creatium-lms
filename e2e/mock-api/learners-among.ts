// Whose learners a course's list and file are narrowed to: one team with the teams below it, or
// one group of the company or of the course, as the real API does (apps/api/src/progress/must-see.ts).
import { inCourseGroup } from './course-groups-store.ts';
import { covers } from './org-tree-read.ts';
import { treeNow } from './org-tree.ts';
import { factsOf } from './people-facts.ts';
import { groupsNow, peopleNow, permissionsNow } from './people.ts';
import { progressReach } from './progress-reach.ts';

type Has = (userId: string) => boolean;

function inTeam(token: string, teamId: string): Has | null {
  const tree = treeNow(token);
  if (!tree.units.has(teamId) || !covers(tree, progressReach(token) ?? [], teamId)) {
    return null;
  }
  const people = peopleNow(token);
  return (userId) => {
    const placed = tree.members.filter((held) => held.person.id === userId);
    const person = people.find((one) => one.id === userId);
    const units = placed.length > 0 ? placed.map((held) => held.unitId) : unitsOf(person);
    return units.some((unit) => covers(tree, [teamId], unit));
  };
}

const unitsOf = (person: Parameters<typeof factsOf>[0] | undefined): readonly string[] =>
  person ? factsOf(person).units : [];

function inGroup(token: string, groupId: string): Has | null {
  const group = groupsNow(token).find(({ id }) => id === groupId);
  return group && permissionsNow(token).includes('people.read')
    ? (userId) => group.members.some(({ personId }) => personId === userId)
    : null;
}

/** Who is in the team or group asked for: everyone where none is, null for one not to be seen. */
export function amongAsked(token: string, query: URLSearchParams, courseId: string): Has | null {
  const [team, group] = [query.get('unitId'), query.get('groupId')];
  const own = { groupId: query.get('courseGroupId'), setId: query.get('courseGroupSetId') };
  if (own.groupId !== null || own.setId !== null) {
    return inCourseGroup(token, courseId, own);
  }
  if (team !== null) {
    return inTeam(token, team);
  }
  return group === null ? () => true : inGroup(token, group);
}
