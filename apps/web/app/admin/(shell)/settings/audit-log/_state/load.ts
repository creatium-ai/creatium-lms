import 'server-only';
import type { AuditEvent, AuditParty, Permission } from '@open-lms/contracts';
import type { ApiFailure } from '../../../../../_api/admin-call';
import { fetchAuditEvents } from '../../../../../_api/audit-events';
import { loadCourse } from '../../../../../_api/courses';
import { loadPerson } from '../../../../../_api/people';
import { nameOf } from '../../../people/_copy/people';
import { firstPage } from '../../../../_list/page-numbers';
import { onlyTheCursor, problemOf, type ListProblem } from '../../../../_list/problem';
import { toAuditRow, type AuditRow } from '../_copy/sentence';
import { DIRECTORY, toApiQuery, type AuditState } from './address';
import { connectionTimesOf } from './connections';
import { unitNamesOf } from './units';

export type AuditProblem = ListProblem | { kind: 'too_broad' };

/** Names for the active filters. */
export interface FilterNames {
  who: string | null;
  about: string | null;
  course: string | null;
}

export type AuditView = { state: AuditState; names: FilterNames } & (
  | {
      kind: 'records';
      rows: AuditRow[];
      next: string | null;
      /** All records the filters leave, unless counting them took too long. */
      total: number | undefined;
      recovered: boolean;
    }
  | { kind: 'problem'; problem: AuditProblem }
);

type Answer =
  | {
      kind: 'records';
      state: AuditState;
      records: AuditEvent[];
      next: string | null;
      total: number | undefined;
      recovered: boolean;
    }
  | { kind: 'problem'; state: AuditState; problem: AuditProblem };

const problemFor = (failure: ApiFailure): AuditProblem =>
  failure.kind === 'too_broad' ? { kind: 'too_broad' } : problemOf(failure);

async function read(state: AuditState, recovered: boolean): Promise<Answer> {
  const answer = await fetchAuditEvents(toApiQuery(state));
  if (answer.ok) {
    const { items, nextCursor, total } = answer.data;
    return { kind: 'records', state, records: items, next: nextCursor, total, recovered };
  }
  return onlyTheCursor(answer, state.after)
    ? read(firstPage(state), true)
    : { kind: 'problem', state, problem: problemFor(answer) };
}

const partiesOf = (answer: Answer): AuditParty[] =>
  answer.kind === 'records'
    ? answer.records.flatMap(({ actor, subject }) => (actor ? [actor, subject] : [subject]))
    : [];

// Someone the directory removed has no page to ask for, but the records still name them.
async function nameFor(id: string | null, answer: Answer): Promise<string | null> {
  if (id === null || id === DIRECTORY) {
    return null;
  }
  const listed = partiesOf(answer).find((party) => party.type === 'person' && party.id === id);
  if (listed?.name) {
    return listed.name;
  }
  const person = await loadPerson(id);
  return person.ok ? nameOf({ name: person.data.displayName, email: person.data.email }) : null;
}

async function courseName(
  answer: Answer,
  permissions: readonly Permission[],
): Promise<string | null> {
  const { course } = answer.state;
  if (course === null || answer.kind === 'problem') {
    return null;
  }
  const subject = answer.records[0]?.subject;
  if (subject || !permissions.includes('courses.manage')) {
    return subject?.name ?? null;
  }
  const result = await loadCourse(course);
  return result.ok ? result.data.title : null;
}

/**
 * One page of the log for the state in the address, or the reason there is none. The names in it
 * are links to what `permissions` let the reader open.
 */
export async function loadAudit(
  asked: AuditState,
  permissions: readonly Permission[],
): Promise<AuditView> {
  const answer = await read(asked, false);
  const records = answer.kind === 'records' ? answer.records : [];
  const [who, about, course, units, connections] = await Promise.all([
    nameFor(asked.who, answer),
    nameFor(asked.about, answer),
    courseName(answer, permissions),
    unitNamesOf(records),
    connectionTimesOf(records),
  ]);
  const names = { who, about, course };
  if (answer.kind === 'problem') {
    return { ...answer, names };
  }
  const { records: _records, ...page } = answer;
  const known = { units, connections };
  return { ...page, rows: records.map((event) => toAuditRow(event, known, permissions)), names };
}
