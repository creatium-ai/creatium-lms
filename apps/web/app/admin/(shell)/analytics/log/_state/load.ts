import 'server-only';
import type { LearningLogEvent, Permission } from '@open-lms/contracts';
import { fetchLearningLog } from '../../../../../_api/learning-log';
import { loadPerson } from '../../../../../_api/people';
import { firstPage } from '../../../../_list/page-numbers';
import { onlyTheCursor, problemOf } from '../../../../_list/problem';
import type { AuditProblem } from '../../../settings/audit-log/_state/load';
import { learnerName, toLogRow, type LogRow } from '../_screen/sentence';
import { toLogQuery, type LogState } from './address';

/** Names for the active filters, when they are known. */
export interface LogNames {
  person: string | null;
  course: string | null;
}

export type LogView = { state: LogState; names: LogNames } & (
  | { kind: 'records'; rows: LogRow[]; next: string | null; recovered: boolean }
  | { kind: 'problem'; problem: AuditProblem }
);

type Answer =
  | {
      kind: 'records';
      state: LogState;
      events: LearningLogEvent[];
      next: string | null;
      recovered: boolean;
    }
  | { kind: 'problem'; state: LogState; problem: AuditProblem };

async function read(state: LogState, recovered: boolean): Promise<Answer> {
  const answer = await fetchLearningLog(toLogQuery(state));
  if (answer.ok) {
    const { items, nextCursor } = answer.data;
    return { kind: 'records', state, events: items, next: nextCursor, recovered };
  }
  if (onlyTheCursor(answer, state.after)) {
    return read(firstPage(state), true);
  }
  const problem: AuditProblem =
    answer.kind === 'too_broad' ? { kind: 'too_broad' } : problemOf(answer);
  return { kind: 'problem', state, problem };
}

// The steps of one person or one course name it. Without any, only a person can be asked for.
async function namesOf(
  { person, course }: LogState,
  first: LearningLogEvent | undefined,
): Promise<LogNames> {
  if (first) {
    return {
      person: person && learnerName(first.person),
      course: course && first.course.title,
    };
  }
  const found = person === null ? null : await loadPerson(person);
  return { person: found?.ok ? learnerName(found.data) : null, course: null };
}

/** One page of the log for the state in the address, or the reason there is none. */
export async function loadLog(
  asked: LogState,
  permissions: readonly Permission[],
): Promise<LogView> {
  const answer = await read(asked, false);
  if (answer.kind === 'problem') {
    return { ...answer, names: await namesOf(asked, undefined) };
  }
  const { events, ...page } = answer;
  return {
    ...page,
    rows: events.map((event) => toLogRow(event, permissions)),
    names: await namesOf(asked, events[0]),
  };
}
