import 'server-only';
import { loadCourseGroups } from '../../../../_api/course-groups';
import { loadGroup } from '../../../../_api/groups';
import { fetchUnit } from '../../../../_api/org-units';
import type { Among, ChosenAmong } from './learner-filter';
import { chosenIn } from './in-course';

async function teamOf(chosen: Among): Promise<ChosenAmong> {
  const answer = await fetchUnit(chosen.id);
  if (!answer.ok) {
    return chosen;
  }
  const { name, kind, path, childCount } = answer.data;
  const above = path.map((unit) => unit.name).join(' / ');
  const place = above === '' ? `a ${kind}` : `a ${kind} in ${above}`;
  return { ...chosen, name, place, below: childCount > 0 };
}

async function groupOf(chosen: Among): Promise<ChosenAmong> {
  const answer = await loadGroup(chosen.id);
  return answer.ok ? { ...chosen, name: answer.data.name, place: 'a group', below: false } : chosen;
}

async function inCourse(courseId: string, chosen: Among): Promise<ChosenAmong> {
  const answer = await loadCourseGroups(courseId);
  const found = answer.ok ? chosenIn(answer.data) : [];
  return found.find(({ kind, id }) => kind === chosen.kind && id === chosen.id) ?? chosen;
}

/** The chosen team or group with its name, or as it came while that cannot be read. */
export function loadAmong(courseId: string, chosen: Among): Promise<ChosenAmong> {
  switch (chosen.kind) {
    case 'team':
      return teamOf(chosen);
    case 'group':
      return groupOf(chosen);
    default:
      return inCourse(courseId, chosen);
  }
}
