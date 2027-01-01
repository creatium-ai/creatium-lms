import {
  ChoiceStart,
  ChoiceResult,
  ChoiceParams,
  LtiToolParams,
  LtiToolChoices,
} from '@open-lms/contracts';
import {
  addonsOf,
  findLtiTool,
  openChoice,
  readChoice,
  listLtiTools,
  toolsWithResults,
  type Database,
} from '@open-lms/db';
import { isStopped } from '../addons/stopped.js';
import { type Api } from '../http/route.js';
import { type LtiContext } from '../lti/context.js';
import { hashOf, newSecret } from '../lti/http.js';
import { noSuchTool } from './lti-tool-refusals.js';
import { mayOpenAt, toolsAreOff } from '../lti/opens-at.js';

const AUTHOR = 'courses.manage';

async function choicesOf(
  db: Database,
  organisationId: string,
  addonHosts: readonly string[],
): Promise<LtiToolChoices['items']> {
  const [tools, withResults, addons] = await Promise.all([
    listLtiTools(db, organisationId),
    toolsWithResults(db, organisationId),
    addonsOf(db, organisationId, addonHosts),
  ]);
  const stopped = new Set(addons.flatMap((addon) => (addon.stopped ? addon.toolId : [])));
  return tools.map(({ id, name, deepLinkUrl }) => ({
    id,
    name,
    ...(deepLinkUrl && !stopped.has(id) && { canChoose: true }),
    ...(stopped.has(id) && { isStopped: true as const }),
    hasResults: withResults.has(id),
  }));
}

/** For a course author choosing the tool a course launches. */
export function registerLtiToolChoices(api: Api, db: () => Database, lti: () => LtiContext): void {
  registerPicker(api, lti);
  api.route({
    method: 'get',
    path: '/lti-tools',
    access: AUTHOR,
    response: LtiToolChoices,
    handler: async ({ principal }) => {
      const isOff = toolsAreOff(lti);
      const addonHosts = isOff ? [] : lti().addonHosts;
      return { items: await choicesOf(db(), principal.organisationId, addonHosts), isOff };
    },
  });
}

function registerPicker(api: Api, lti: () => LtiContext) {
  api.route({
    method: 'post',
    path: '/lti-tools/:toolId/choices',
    access: AUTHOR,
    params: LtiToolParams,
    response: ChoiceStart,
    errors: ['not_found', 'lti_unavailable'],
    cacheControl: 'no-store',
    handler: async ({ principal, params }) => {
      const ctx = lti();
      const { organisationId, id: userId } = principal;
      const tool = await findLtiTool(ctx.db(), organisationId, params.toolId);
      if (
        !tool?.deepLinkUrl ||
        !mayOpenAt(lti)(tool.deepLinkUrl) ||
        !mayOpenAt(lti)(tool.loginUrl) ||
        (await isStopped(ctx, tool.id, 'choice'))
      ) {
        throw noSuchTool();
      }
      const startKey = newSecret();
      const { launchId } = await openChoice(ctx.db(), {
        organisationId,
        userId,
        toolId: tool.id,
        startHash: hashOf(startKey),
        targetLinkUri: tool.deepLinkUrl,
      });
      return { launchId, startKey, startUrl: ctx.settings.publicUrl + '/lti/start' };
    },
  });
  registerResult(api, lti);
}
function registerResult(api: Api, lti: () => LtiContext) {
  api.route({
    method: 'get',
    path: '/lti-choices/:choiceId',
    access: AUTHOR,
    params: ChoiceParams,
    response: ChoiceResult,
    errors: ['lti_unavailable'],
    cacheControl: 'no-store',
    handler: async ({ principal, params }): Promise<ChoiceResult> => {
      const found = await readChoice(lti().db(), params.choiceId, {
        organisationId: principal.organisationId,
        userId: principal.id,
      });
      if (!found) {
        return { status: 'expired' };
      }
      const { outcome, url, title } = found.choice;
      if (outcome === 'chosen' && url) {
        return { status: 'chosen', title: title ?? '', url };
      }
      return { status: outcome === 'empty' || outcome === 'error' ? outcome : 'waiting' };
    },
  });
}
