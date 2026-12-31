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
  keepSignedLaunch,
  launchCourse,
  launchItem,
  type LaunchRequest,
  type LaunchResult,
  OPENED_ITEM_KINDS,
} from '@open-lms/db';
import { cmi5Launch } from '../cmi5/launch.js';
import { type Log } from '../http/request-context.js';
import { type Api } from '../http/route.js';
import { afterLearning, giveNextIn } from '../next-courses/give.js';
import { type LtiContext } from '../lti/context.js';
import { startLti } from '../lti/open-launch.js';
import { isScoredLink, scoredLink, type Scoring } from '../modules/context/scored-link.js';
import { type ScormContent, scormLaunch } from '../scorm/launch.js';
import { noSuchCourse } from './course-shapes.js';
import { launchAnswer } from './launch-answer.js';
import { REFUSED } from './learning-refusals.js';

// A coach or roleplay opens through its own launch, which hands it the learner's context.
const PLAYED_KINDS = OPENED_ITEM_KINDS;

const isTool = ({ course, item }: Pick<Launched, 'course' | 'item'>): boolean =>
  (item ?? course).kind === 'lti';

/** What the kinds of content need to be opened, beside the database. */
export interface Players {
  lti: () => LtiContext;
  scorm?: ScormContent;
  /** Set when scores come back from the install's own sites. */
  scoring?: Scoring;
}

interface Servers extends Players {
  db: () => Database;
  log: Log;
}

type Launched = Extract<LaunchResult, { status: 'launched' }>;

async function answerOf(servers: Servers, request: LaunchRequest, launched: Launched) {
  const answer = await launchAnswer(servers.db(), request, launched, servers.log);
  if (!answer) {
    throw REFUSED.changed();
  }
  const { content } = answer;
  if (content.kind !== 'link') {
    return answer;
  }
  const url = await scoredLink(content.url, launched, servers.scoring);
  return { ...answer, content: { ...content, url } };
}

/** Runs a launch with what its kind of content needs, and says what to open. */
async function launched(
  servers: Servers,
  request: LaunchRequest,
  launch: (alongside: Alongside) => Promise<LaunchResult>,
): Promise<ItemLaunchResponse> {
  const scorm = scormLaunch(servers.scorm);
  const cmi5 = cmi5Launch(servers.scorm, request.userId);
  const result = await launch(async (tx, started) => {
    // Refused before anything is kept: without the LTI settings the course must not count as begun.
    if (isTool(started)) {
      servers.lti();
    }
    await scorm.open(tx, started);
    const opened = await cmi5.open(tx, started);
    if (isScoredLink(started, servers.scoring)) {
      await keepSignedLaunch(tx, started);
    }
    return opened;
  });
  if (result.status !== 'launched') {
    throw result.status === 'not_found' ? noSuchCourse() : REFUSED[result.status]();
  }
  await afterLearning(servers.log, result.attempt.events, giveNextIn(servers.db()));
  const answer = await answerOf(servers, request, result);
  const learner = { organisationId: request.organisationId, id: request.userId };
  const start = isTool(result) ? await startLti(servers.lti(), learner, result) : undefined;
  return {
    ...(start && { lti: start }),
    ...answer,
    scorm: scorm.opened(),
    cmi5: cmi5.opened(),
  };
}

export function registerLaunch(api: Api, db: () => Database, players: Players): void {
  const servers = { db, ...players };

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
    handler: ({ principal, params, query, log }) => {
      const { organisationId, id: userId } = principal;
      const request = { organisationId, userId, ...params, ...query, kinds: PLAYED_KINDS };
      return launched({ ...servers, log }, request, (alongside) =>
        launchItem(db(), request, alongside),
      );
    },
  });
}
