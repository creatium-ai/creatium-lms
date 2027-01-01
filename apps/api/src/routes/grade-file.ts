import {
  CourseParams,
  GradeFileCheckResponse,
  GradeFileQuery,
  GradeFileResponse,
  IMPORT_MEDIA_TYPE,
} from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { checkGradeFile } from '../grade-file/check.js';
import { saveGradeFile } from '../grade-file/save.js';
import { changesOverUnits, type Api } from '../http/route.js';
import { afterLearning, giveNextIn } from '../next-courses/give.js';
import { actorOf } from '../people/answer.js';

// As one correction: whoever reads the gradebook of these people, unless they only audit.
const ACCESS = changesOverUnits('progress.read');
const PATH = '/progress/courses/:courseId/gradebook/spreadsheet';

/**
 * Correcting many scores of one course from a CSV file, in two steps that take the same file: what
 * it would do, and doing it.
 */
export function registerGradeFile(api: Api, db: () => Database): void {
  api.route({
    method: 'post',
    path: `${PATH}/check`,
    access: ACCESS,
    params: CourseParams,
    rawBody: IMPORT_MEDIA_TYPE,
    response: GradeFileCheckResponse,
    errors: ['not_found', 'payload_too_large'],
    handler: ({ principal, scope, params, raw }) =>
      checkGradeFile(db(), { scope, ...params, actorId: principal.id }, raw),
  });

  api.route({
    method: 'post',
    path: PATH,
    access: ACCESS,
    params: CourseParams,
    query: GradeFileQuery,
    rawBody: IMPORT_MEDIA_TYPE,
    response: GradeFileResponse,
    errors: ['not_found', 'payload_too_large', 'conflict'],
    handler: async ({ principal, scope, params, query, raw, requestId, log }) => {
      const book = { scope, ...params, actorId: principal.id };
      const asked = { ...query, book, actor: actorOf(principal, requestId) };
      const { answer, events } = await saveGradeFile(db(), asked, raw);
      log({ level: 'info', msg: 'scores corrected by a file', ...params, ...answer });
      await afterLearning(log, events, giveNextIn(db()));
      return answer;
    },
  });
}
