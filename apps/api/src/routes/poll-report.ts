import {
  ItemParams,
  LEARNERS_FILE_ROWS,
  MAX_POLL_PEOPLE_SHOWN,
  PollReport,
} from '@open-lms/contracts';
import { type Database, pollReport, type PollReportRow, recordLearnersFile } from '@open-lms/db';
import { type Request, type Response } from 'express';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { CSV_TYPE, sendCsv } from '../http/csv.js';
import { overUnits, type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { pollCsv } from '../progress/poll-csv.js';
import { toPollContent } from './poll-values.js';

const ACCESS = overUnits('progress.read');
const PATH = '/progress/courses/:courseId/polls/:itemId';

function found(report: PollReportRow | undefined): PollReportRow {
  if (!report) {
    throw new ApiError('not_found', 'There is no such poll in this course');
  }
  return report;
}

function registerReport(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    params: ItemParams,
    response: PollReport,
    errors: ['not_found'],
    handler: async ({ scope, params }) => {
      const asked = { scope, ...params, limit: MAX_POLL_PEOPLE_SHOWN };
      const { title, poll, results, people } = found(await pollReport(db(), asked));
      return {
        title,
        content: toPollContent(poll),
        results,
        people:
          people &&
          people.map(({ email, ...person }) => ({
            ...person,
            email: person.displayName === null ? email : null,
          })),
      };
    },
  });
}

/** The same as a file. That someone took one with names is recorded, and not what is in it. */
function registerFile(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: `${PATH}/export`,
    access: ACCESS,
    params: ItemParams,
    response: z.string(),
    sends: [CSV_TYPE],
    statuses: [200],
    send: (csv: string, _req: Request, res: Response) =>
      Promise.resolve(sendCsv(res, 'poll.csv', csv)),
    cacheControl: 'no-store',
    errors: ['not_found'],
    handler: async ({ principal, scope, params, requestId }) => {
      const asked = { scope, ...params, limit: LEARNERS_FILE_ROWS + 1 };
      const report = found(await pollReport(db(), asked));
      const { people } = report;
      if (people && people.length > LEARNERS_FILE_ROWS) {
        throw new ApiError('query_too_broad', 'Too many people answered for one file');
      }
      if (people) {
        const details = { filter: 'all' as const, rows: String(people.length) };
        await recordLearnersFile(db(), actorOf(principal, requestId), params.courseId, details);
      }
      return pollCsv(report);
    },
  });
}

/** What came of a poll. One without names has no word about people, for whoever asks. */
export function registerPollReport(api: Api, db: () => Database): void {
  registerReport(api, db);
  registerFile(api, db);
}
