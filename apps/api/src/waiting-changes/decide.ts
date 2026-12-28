import { type DecidedChange, type WaitingChangeParams } from '@open-lms/contracts';
import {
  applyWaitingChange,
  type DecideResult,
  discardWaitingChange,
  type Transaction,
  type WaitingChangeKey,
  type WaitingChangeRow,
} from '@open-lms/db';
import { type By } from '../draft-courses/by.js';
import { ApiError } from '../errors.js';
import { silentLog } from '../http/request-context.js';
import { actorOf } from '../people/answer.js';
import { carryOut } from './carry-out.js';
import { changeOf } from './change-of.js';
import { noLongerFits } from './refusals.js';

/** An assistant is told what to read again. Whoever applies a change is told in other words. */
const CHANGED_SINCE = new Set<string>(['modules_changed', 'page_changed', 'not_found']);

/** The one line about it comes after the commit: until then another decision can undo the save. */
const applying = (by: By) => async (db: Transaction, row: WaitingChangeRow) => {
  try {
    await carryOut({ ...by, db, log: silentLog, mayChangePublished: true }, changeOf(row));
  } catch (fault) {
    const isOld = fault instanceof ApiError && CHANGED_SINCE.has(fault.code);
    throw isOld ? noLongerFits() : fault;
  }
};

const keyOf = (by: By, { courseId, changeId }: WaitingChangeParams): WaitingChangeKey => ({
  organisationId: by.principal.organisationId,
  courseId: courseId.toLowerCase(),
  id: changeId.toLowerCase(),
});

/** What became of it, which is what somebody else decided when they were first. */
function told(by: By, key: WaitingChangeKey, { status }: DecideResult): DecidedChange {
  if (status === 'not_found') {
    throw new ApiError('not_found', 'There is no such change in this course');
  }
  const { courseId, id: changeId } = key;
  by.log({ level: 'info', msg: `course change ${status}`, courseId, changeId });
  return { state: status };
}

/** Makes the change and closes it: both or neither. */
export async function applyChange(by: By, params: WaitingChangeParams): Promise<DecidedChange> {
  const key = keyOf(by, params);
  const actor = actorOf(by.principal, by.requestId);
  return told(by, key, await applyWaitingChange(by.db, actor, key, applying(by)));
}

export async function discardChange(by: By, params: WaitingChangeParams): Promise<DecidedChange> {
  const key = keyOf(by, params);
  const actor = actorOf(by.principal, by.requestId);
  return told(by, key, await discardWaitingChange(by.db, actor, key));
}
