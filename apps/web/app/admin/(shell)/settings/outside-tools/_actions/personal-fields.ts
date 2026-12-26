import 'server-only';
import type { LtiField, LtiTool, LtiToolChange } from '@open-lms/contracts';
import type { ApiResult } from '../../../../../_api/admin-call';
import { changeLtiTool, fetchLtiTools } from '../../../../../_api/lti-tools';
import { withMyTicks } from '../_state/allowed';
import { reasonOf, refused, type Refused } from './outcome';

// Another try is needed only when someone else saves between my read and my write.
const TRIES = 3;

async function allowedNow(toolId: string): Promise<LtiField[] | Refused> {
  const answer = await fetchLtiTools();
  if (!answer.ok) {
    const why = answer.kind === 'off' ? refused('failed') : reasonOf(answer);
    // Nothing was sent, so there is nothing to go and check.
    return why.reason === 'unreachable' ? refused('failed') : why;
  }
  const tool = answer.data.items.find(({ id }) => id === toolId);
  return tool ? tool.allowedFields : refused('gone');
}

const isOnOlderList = (answer: ApiResult<LtiTool>): boolean =>
  !answer.ok && answer.kind === 'conflict' && (answer.paths ?? []).includes('allowedFields');

/**
 * The API replaces the whole list, so it is read again first, and only my ticks go on it. It takes
 * the new list only while the one that was read is still there; else my ticks go on the newer one.
 */
export async function changeWithMyTicks(
  toolId: string,
  change: LtiToolChange & { allowedFields: LtiField[] },
  was: readonly LtiField[],
  triesLeft = TRIES,
): Promise<ApiResult<LtiTool> | Refused> {
  const now = await allowedNow(toolId);
  if ('kind' in now) {
    return now;
  }
  const allowedFields = withMyTicks(now, was, change.allowedFields);
  const answer = await changeLtiTool(toolId, {
    ...change,
    allowedFields,
    was: { allowedFields: now },
  });
  return isOnOlderList(answer) && triesLeft > 1
    ? changeWithMyTicks(toolId, change, was, triesLeft - 1)
    : answer;
}
