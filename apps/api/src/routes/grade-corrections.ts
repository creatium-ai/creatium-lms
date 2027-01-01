import {
  CorrectGradeBody,
  LessonGrade,
  LessonGradeParams,
  type NotCorrectable,
} from '@open-lms/contracts';
import {
  correctGrade,
  findLessonToCorrect,
  type CorrectionResult,
  type Database,
  type LessonToCorrect,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { changedMeanwhile } from '../http/changed-meanwhile.js';
import { allows, changesOverUnits, overUnits, type Api } from '../http/route.js';
import { afterLearning, giveNextIn } from '../next-courses/give.js';
import { actorOf } from '../people/answer.js';
import { iso } from './course-shapes.js';
import { uncorrectedScore } from './reported-scores.js';

// Whoever reads the gradebook of these people corrects it too, unless they only audit or the
// score is their own. The same people review what is handed in.
const ACCESS = overUnits('progress.read');
const MAY_CORRECT = changesOverUnits('progress.read');
const PATH = '/progress/courses/:courseId/gradebook/:userId/lessons/:lessonId';

const NOT_CORRECTED: Record<Exclude<CorrectionResult['status'], 'saved'>, () => ApiError> = {
  not_found: () => new ApiError('not_found', 'There is no such score in the gradebook'),
  own: () => new ApiError('forbidden', 'You cannot correct your own score'),
  not_started: () => new ApiError('conflict', 'This person has not started the lesson'),
  not_accepted: () => new ApiError('conflict', 'Review the work of this person first'),
  changed_meanwhile: () => changedMeanwhile('this score', ['seen']),
};

interface Asked {
  organisationId: string;
  courseId: string;
  lessonId: string;
}

async function toLessonGrade(
  db: Database,
  { enrolmentId, corrections }: LessonToCorrect,
  { organisationId, courseId, lessonId }: Asked,
  notCorrectable: NotCorrectable | null,
): Promise<LessonGrade> {
  const itemId = lessonId === courseId ? null : lessonId;
  return {
    reported: await uncorrectedScore(db, organisationId, { enrolmentId, itemId }),
    corrections: corrections.map(({ number, score, reason, correctedAt, byName }) => ({
      number,
      score,
      reason,
      correctedAt: iso(correctedAt),
      byName,
    })),
    ...(notCorrectable && { notCorrectable }),
  };
}

function registerReading(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    params: LessonGradeParams,
    response: LessonGrade,
    errors: ['not_found'],
    handler: async ({ principal, scope, params }) => {
      const found = await findLessonToCorrect(db(), { scope, ...params });
      if (!found) {
        throw NOT_CORRECTED.not_found();
      }
      const whyNot = params.userId === principal.id ? 'own' : found.notYet;
      const why = allows(MAY_CORRECT, principal) ? whyNot : 'read_only';
      const { organisationId } = principal;
      return toLessonGrade(db(), found, { organisationId, ...params }, why);
    },
  });
}

/** The course grade follows, and with it the completion of a course with a pass grade. */
function registerCorrecting(api: Api, db: () => Database): void {
  api.route({
    method: 'post',
    path: `${PATH}/corrections`,
    access: MAY_CORRECT,
    params: LessonGradeParams,
    body: CorrectGradeBody,
    response: LessonGrade,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, scope, params, body, requestId, log }) => {
      const asked = { scope, ...params, ...body };
      const result = await correctGrade(db(), actorOf(principal, requestId), asked);
      if (result.status !== 'saved') {
        throw NOT_CORRECTED[result.status]();
      }
      if (result.changed) {
        const { courseId, userId: personId } = params;
        log({ level: 'info', msg: 'score corrected', courseId, personId });
      }
      await afterLearning(log, result.events, giveNextIn(db()));
      const { organisationId } = principal;
      return toLessonGrade(db(), result.lesson, { organisationId, ...params }, null);
    },
  });
}

/** One score of the gradebook: every correction of it, and the next one. */
export function registerGradeCorrections(api: Api, db: () => Database): void {
  registerReading(api, db);
  registerCorrecting(api, db);
}
