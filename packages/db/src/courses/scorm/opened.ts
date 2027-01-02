import { type AttemptState } from '../attempt-state.js';
import { saveContentResult } from '../content-result.js';
import { type Database } from '../../sign-in.js';
import { findScormAttemptId, findScormFile, holdLaunched, type ScormAddress } from './session.js';

/**
 * The first file of a content package that waited to be opened: the lesson is done. Undefined when
 * it was done before, or is no longer open to its learner.
 */
export const completeOpened = (
  db: Database,
  address: ScormAddress,
  pathKey: string,
): Promise<AttemptState | undefined> =>
  db.transaction(async (tx) => {
    await holdLaunched(tx, address.tokenHash);
    const file = await findScormFile(tx, address, pathKey);
    const attemptId = file?.completes ? await findScormAttemptId(tx, address) : undefined;
    return attemptId === undefined
      ? undefined
      : saveContentResult(tx, attemptId, { completed: true, progress: null, totalTimeSeconds: 0 });
  });
