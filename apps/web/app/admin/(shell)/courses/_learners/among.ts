import 'server-only';
import { loadGroup } from '../../../../_api/groups';
import { fetchUnit } from '../../../../_api/org-units';
import type { Among, ChosenAmong } from './learner-filter';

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

/** The chosen team or group with its name, or as it came while that cannot be read. */
export const loadAmong = (chosen: Among): Promise<ChosenAmong> =>
  chosen.kind === 'team' ? teamOf(chosen) : groupOf(chosen);
