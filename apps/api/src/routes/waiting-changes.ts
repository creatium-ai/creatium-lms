import {
  CourseParams,
  DecidedChange,
  WaitingChangeParams,
  WaitingChanges,
} from '@open-lms/contracts';
import { type Api } from '../http/route.js';
import { applyChange, discardChange } from '../waiting-changes/decide.js';
import { listWaiting } from '../waiting-changes/list.js';
import { type DraftNeeds } from './draft-answers.js';

const ACCESS = 'courses.manage';
const PATH = '/courses/:courseId/waiting-changes';

const DECISIONS = {
  apply: { decide: applyChange, errors: ['conflict', 'item_not_openable', 'lti_unavailable'] },
  discard: { decide: discardChange, errors: [] },
} as const;

/**
 * What assistants asked for in a published course. Only a person decides on it, so none of this is
 * a tool: an assistant may ask, and never apply. It stays here while assistants are switched off.
 */
export function registerWaitingChanges(api: Api, { db, lti }: DraftNeeds): void {
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    params: CourseParams,
    response: WaitingChanges,
    handler: async ({ principal, params }) => ({
      changes: await listWaiting({ db: db(), principal }, params.courseId),
    }),
  });
  for (const [action, { decide, errors }] of Object.entries(DECISIONS)) {
    api.route({
      method: 'post',
      path: `${PATH}/:changeId/${action}`,
      access: ACCESS,
      params: WaitingChangeParams,
      response: DecidedChange,
      errors,
      handler: ({ principal, params, requestId, log }) =>
        decide({ db: db(), principal, requestId, log, lti }, params),
    });
  }
}
