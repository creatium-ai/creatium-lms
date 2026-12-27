import { type CourseItemRow, type CourseRow, openLtiLaunch } from '@open-lms/db';
import { type LtiContext } from './context.js';
import { hashOf, newSecret } from './http.js';

export interface LtiStart {
  startUrl: string;
  launchId: string;
  startKey: string;
}

interface LaunchedTool {
  organisationId: string;
  userId: string;
  attemptId: string;
  course: Pick<CourseRow, 'id' | 'ltiToolId'>;
  /** The lesson that opens the tool. Null when the whole course does. */
  item: Pick<CourseItemRow, 'id' | 'ltiToolId'> | null;
}

/**
 * Opens the LTI launch of a course or lesson that its own launch just allowed. The start key goes to the
 * learner's own browser once, in the launch answer; only its hash is kept.
 */
async function openLtiStart(ctx: LtiContext, launched: LaunchedTool): Promise<LtiStart> {
  const startKey = newSecret();
  const opened = await openLtiLaunch(ctx.db(), {
    organisationId: launched.organisationId,
    userId: launched.userId,
    courseId: launched.course.id,
    itemId: launched.item?.id,
    attemptId: launched.attemptId,
    toolId: (launched.item ?? launched.course).ltiToolId as string,
    startHash: hashOf(startKey),
  });
  return { startUrl: `${ctx.settings.publicUrl}/lti/start`, launchId: opened.launchId, startKey };
}

/** The same, from what the course launch answered. */
export const startLti = (
  lti: LtiContext,
  principal: { organisationId: string; id: string },
  launched: { attempt: { id: string } } & Pick<LaunchedTool, 'course' | 'item'>,
) =>
  openLtiStart(lti, {
    organisationId: principal.organisationId,
    userId: principal.id,
    attemptId: launched.attempt.id,
    course: launched.course,
    item: launched.item,
  });
