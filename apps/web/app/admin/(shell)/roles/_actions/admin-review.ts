import 'server-only';
import { PersonParams, type Person } from '@open-lms/contracts';
import { loadMe } from '../../../../_api/me';
import { SHOWN_ADMIN } from '../../../../_api/one-admin';
import { fetchPerson } from '../../../../_api/people';
import { takeRoleQuestion, type TakeQuestion } from '../../people/_copy/take-role';
import type { Viewer } from '../../people/_person/rules';
import { removeBlocked } from '../_rules/holders';

export type AdminReview =
  | { kind: 'ready'; pair: NonNullable<Person['adminGrantReview']>; question: TakeQuestion }
  | { kind: 'unavailable' | 'blocked' | 'gone' };

/** Read only the current Admin confirmation for an authorized holder. */
export async function reviewAdmin(id: unknown, viewerId: unknown): Promise<AdminReview> {
  const params = PersonParams.safeParse({ id });
  if (!params.success) {
    return { kind: 'gone' };
  }
  const me = await loadMe();
  if (me.kind !== 'ok' || me.me.id !== viewerId || !me.me.permissions.includes('roles.manage')) {
    return { kind: 'blocked' };
  }
  const reply = await fetchPerson(params.data.id, undefined, true);
  if (!reply.ok) {
    return { kind: reply.kind === 'not_found' ? 'gone' : 'unavailable' };
  }
  return reviewedQuestion(me.me, reply.data, params.data.id);
}

function reviewedQuestion(viewer: Viewer, person: Person, id: string): AdminReview {
  const pair = person.adminGrantReview;
  if (person.id !== id || removeBlocked(viewer, person, SHOWN_ADMIN) !== null) {
    return { kind: 'blocked' };
  }
  if (pair === undefined) {
    return { kind: 'unavailable' };
  }
  if (pair.admin === null && pair.itAdmin === null) {
    return { kind: 'blocked' };
  }
  return { kind: 'ready', pair, question: takeRoleQuestion(person, SHOWN_ADMIN) };
}
