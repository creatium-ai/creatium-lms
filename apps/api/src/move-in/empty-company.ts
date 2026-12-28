import {
  keepArrival,
  LostArrival,
  onlyAnEmptyCompanyGoes,
  type Database,
  type MoveInEnd,
} from '@open-lms/db';
import { type MediaStore } from '../storage/media-store.js';
import { clearFiles } from './clear-files.js';

export interface LastStep {
  db: Database;
  store: MediaStore;
  /** The company the admin began in, and this server. */
  who: { organisationId: string; worker: string };
  signal: AbortSignal;
}

/**
 * Deletes the files of the company the admin began in, before the other one opens. The record of
 * the move goes at that moment, so a server that stopped after it would leave files that nothing
 * names. Until then the next server finds the move, and clears the rest.
 */
export async function clearBeforeOpening(step: LastStep, end: MoveInEnd): Promise<void> {
  const { db, store, who, signal } = step;
  if (!(await onlyAnEmptyCompanyGoes(db, end))) {
    return;
  }
  const mayGoOn = async () => {
    signal.throwIfAborted();
    await keepArrival(db, who);
  };
  try {
    await clearFiles(store, who.organisationId, mayGoOn);
    // Storage that had nothing to delete did not ask.
    await mayGoOn();
  } catch (err) {
    if (err instanceof LostArrival || signal.aborted) {
      throw err;
    }
    // The old LMS is closed for good, so storage must not keep this one closed as well. What is
    // left is tried once more after the opening, and the log says so then.
  }
}
