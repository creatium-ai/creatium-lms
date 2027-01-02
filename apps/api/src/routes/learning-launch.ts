import {
  CourseParams,
  ItemLaunchQuery,
  ItemLaunchResponse,
  ItemParams,
  LaunchResponse,
} from '@open-lms/contracts';
import {
  type Alongside,
  type Database,
  launchCourse,
  launchItem,
  type Launched,
  type LaunchRequest,
  type LaunchResult,
  OPENED_ITEM_KINDS,
  type Transaction,
} from '@open-lms/db';
import { isStopped } from '../addons/stopped.js';
import { cmi5Launch } from '../cmi5/launch.js';
import { ApiError } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { type Api } from '../http/route.js';
import { type AiProviders } from '../modules/ai-provider/settings.js';
import { afterLearning, giveNextIn } from '../next-courses/give.js';
import { type LtiContext } from '../lti/context.js';
import { startLti } from '../lti/open-launch.js';
import { explaining } from '../page-explanation/explain.js';
import { type ScormContent, scormLaunch } from '../scorm/launch.js';
import { noSuchCourse } from './course-shapes.js';
import { launchAnswer } from './launch-answer.js';
import { REFUSED } from './learning-refusals.js';

// A coach or roleplay opens through its own launch, which hands it the learner's context.
const PLAYED_KINDS = OPENED_ITEM_KINDS;

const isTool = ({ course, item }: Pick<Launched, 'course' | 'item'>): boolean =>
  (item ?? course).kind === 'lti';

async function refuseStopped(
  ctx: LtiContext,
  { course, item }: Pick<Launched, 'course' | 'item'>,
  tx: Transaction,
): Promise<void> {
  const { ltiToolId, contentUrl } = item ?? course;
  const opensAt = contentUrl ?? undefined;
  if (ltiToolId && (await isStopped(ctx, ltiToolId, 'launch', { tx, opensAt }))) {
    throw new ApiError('lti_unavailable', 'This tool is stopped for now');
  }
}

interface Servers {
  db: () => Database;
  lti: () => LtiContext;
  scorm?: ScormContent;
  ai: AiProviders;
}

/** Runs a launch with what its kind of content needs, and says what to open. */
async function launched(
  servers: Servers & { log: Log },
  request: LaunchRequest,
  launch: (alongside: Alongside) => Promise<LaunchResult>,
): Promise<ItemLaunchResponse> {
  const scorm = scormLaunch(servers.scorm);
  const cmi5 = cmi5Launch(servers.scorm, request.userId);
  const result = await launch(async (tx, started) => {
    // Refused before anything is kept: without the LTI settings the course must not count as begun.
    if (isTool(started)) {
      await refuseStopped(servers.lti(), started, tx);
    }
    await scorm.open(tx, started);
    return cmi5.open(tx, started);
  });
  if (result.status !== 'launched') {
    throw result.status === 'not_found' ? noSuchCourse() : REFUSED[result.status]();
  }
  await afterLearning(servers.log, result.attempt.events, giveNextIn(servers.db()));
  const answer = await launchAnswer(servers.db(), request, result, servers.log);
  if (!answer) {
    throw REFUSED.changed();
  }
  const learner = { organisationId: request.organisationId, id: request.userId };
  const start = isTool(result) ? await startLti(servers.lti(), learner, result) : undefined;
  return {
    ...(start && { lti: start }),
    ...answer,
    scorm: scorm.opened(),
    cmi5: cmi5.opened(),
  };
}

export function registerLaunch(
  api: Api,
  db: () => Database,
  lti: () => LtiContext,
  scorm: ScormContent | undefined,
  ai: AiProviders,
): void {
  const servers = { db, lti, scorm, ai };

  /** Starts my attempt at a course or carries on with it, and says what to open. */
  api.route({
    method: 'post',
    path: '/me/courses/:courseId/launch',
    access: 'signed-in',
    params: CourseParams,
    response: LaunchResponse,
    handler: async ({ principal, params, log }) => {
      const { organisationId, id: userId } = principal;
      const request = { organisationId, userId, ...params, kinds: PLAYED_KINDS };
      const { item: _item, ...answer } = await launched({ ...servers, log }, request, (alongside) =>
        launchCourse(db(), request, alongside),
      );
      return answer;
    },
  });

  /** The same for one item of a course made of modules. */
  api.route({
    method: 'post',
    path: '/me/courses/:courseId/items/:itemId/launch',
    access: 'signed-in',
    params: ItemParams,
    query: ItemLaunchQuery,
    response: ItemLaunchResponse,
    handler: async ({ principal, params, query, log }) => {
      const { organisationId, id: userId } = principal;
      const request = { organisationId, userId, ...params, ...query, kinds: PLAYED_KINDS };
      const answer = await launched({ ...servers, log }, request, (alongside) =>
        launchItem(db(), request, alongside),
      );
      return { ...answer, ...(await explaining({ db: db(), ai }, organisationId, answer.page)) };
    },
  });
}
