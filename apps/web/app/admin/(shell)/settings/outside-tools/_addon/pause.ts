import 'server-only';
import { AddonPausedBody, LtiToolParams } from '@open-lms/contracts';
import { pauseAddon } from '../../../../../_api/lti-addons';
import { changed, reasonOf, refused, type Refused } from '../_actions/outcome';

export type PauseResult = { kind: 'paused' } | Refused;

/** Stops an add-on, or turns it back on. */
export async function setPaused(
  id: unknown,
  isPaused: unknown,
  drops?: unknown,
): Promise<PauseResult> {
  const params = LtiToolParams.safeParse({ toolId: id });
  const body = AddonPausedBody.safeParse({ paused: isPaused, dropWaiting: drops });
  if (!params.success || !body.success) {
    return refused('failed');
  }
  const { toolId } = params.data;
  const answer = await pauseAddon(toolId, body.data);
  if (!answer.ok) {
    return reasonOf(answer);
  }
  changed(body.data.paused ? 'add-on paused' : 'add-on turned back on', toolId);
  return { kind: 'paused' };
}
