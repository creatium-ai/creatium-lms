import 'server-only';
import type { LtiField } from '@open-lms/contracts';
import { fetchLtiTools } from '../../../../../_api/lti-tools';
import { withMyTicks } from '../_state/allowed';
import { reasonOf, refused, type Refused } from './outcome';

/** The API replaces the whole list, so it is read again first, and only my ticks go on it. */
export async function fieldsToAllow(
  toolId: string,
  was: readonly LtiField[],
  mine: readonly LtiField[],
): Promise<LtiField[] | Refused> {
  const answer = await fetchLtiTools();
  if (!answer.ok) {
    const why = answer.kind === 'off' ? refused('failed') : reasonOf(answer);
    // Nothing was sent, so there is nothing to go and check.
    return why.reason === 'unreachable' ? refused('failed') : why;
  }
  const tool = answer.data.items.find(({ id }) => id === toolId);
  return tool ? withMyTicks(tool.allowedFields, was, mine) : refused('gone');
}
