import 'server-only';
import type { LtiField, LtiTool, LtiToolChange } from '@open-lms/contracts';
import type { ApiResult } from '../../../../../_api/admin-call';
import { changeLtiTool, fetchLtiTools } from '../../../../../_api/lti-tools';
import { untilNewest } from '../../../../_form/until-newest';
import { withMyTicks } from '../_state/allowed';
import { reasonOf, refused, type Refused } from './outcome';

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

/**
 * The API replaces the whole list, so it is read again first, and only my ticks go on it. It takes
 * the new list only while the one that was read is still there; else my ticks go on the newer one.
 */
export const changeWithMyTicks = (
  toolId: string,
  change: LtiToolChange & { allowedFields: LtiField[] },
  was: readonly LtiField[],
): Promise<ApiResult<LtiTool> | Refused> =>
  untilNewest(['allowedFields'], async () => {
    const now = await allowedNow(toolId);
    if ('kind' in now) {
      return now;
    }
    const allowedFields = withMyTicks(now, was, change.allowedFields);
    const seen = { ...change.was, allowedFields: now };
    return changeLtiTool(toolId, { ...change, allowedFields, was: seen });
  });
