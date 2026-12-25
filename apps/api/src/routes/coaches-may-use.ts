import { CoachesMayUseBody } from '@open-lms/contracts';
import { answerCoachUse, type Database } from '@open-lms/db';
import { z } from 'zod';
import { type Api } from '../http/route.js';
import { coachSourcesOf, isForCoaches } from '../modules/connectors/coach-use.js';
import { personalProvider } from '../modules/connectors/personal.js';
import { type Connectors } from '../modules/connectors/settings.js';
import { actorOf } from '../people/answer.js';
import { forbidden, notConnected, ONE, OWN, params } from './my-connector-parts.js';

export function registerCoachUse(api: Api, db: () => Database, connectors: Connectors): void {
  /** Whether coaches and roleplays may use what is read from the caller's own account. */
  api.route({
    method: 'put',
    path: `${ONE}/coaches`,
    access: 'signed-in',
    params,
    body: CoachesMayUseBody,
    response: z.null(),
    status: 204,
    errors: ['forbidden', 'not_found'],
    handler: async ({ principal, requestId, params: { provider: id }, body, log }) => {
      const provider = personalProvider(connectors, id);
      if (!provider || !isForCoaches(provider)) {
        throw notConnected();
      }
      const result = await answerCoachUse(db(), actorOf(principal, requestId), OWN, {
        provider: id,
        allowed: body.allowed,
        sources: coachSourcesOf(connectors, id),
      });
      if (result !== 'saved') {
        throw result === 'not_allowed' ? forbidden() : notConnected();
      }
      const { allowed } = body;
      log({ level: 'info', msg: 'own connector for coaches', provider: id, allowed });
      return null;
    },
  });
}
