import { type Request, type Response } from 'express';
import { completeOpened, type Database, type ScormAddress } from '@open-lms/db';
import { reasonOf } from '../../errors.js';
import { type Log, requestLog } from '../../http/request-context.js';
import { afterLearning, giveNextIn } from '../../next-courses/give.js';

export interface OpenedFile {
  address: ScormAddress;
  pathKey: string;
}

/**
 * A content package that starts with a page in a tab of its own is done when that is opened. The
 * page comes either way: a reader asks for a PDF in parts, so the next part tries again.
 */
export const noteOpened =
  (db: Database, log: Log) =>
  async (req: Request, res: Response, { address, pathKey }: OpenedFile): Promise<void> => {
    if (req.method !== 'GET') {
      return;
    }
    const line = requestLog(log, res);
    try {
      const attempt = await completeOpened(db, address, pathKey);
      await afterLearning(line, attempt?.events, giveNextIn(db));
    } catch (error) {
      line({ level: 'error', msg: 'opened lesson not completed', error: reasonOf(error) });
    }
  };
