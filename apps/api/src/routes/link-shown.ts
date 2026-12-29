import {
  type CourseContent,
  type ItemContentInput,
  type LibraryContentInput,
} from '@open-lms/contracts';
import { type LinkShown } from '@open-lms/db';

type SentLink = Pick<
  Extract<ItemContentInput, { kind: 'link' }>,
  'activity' | 'openIn' | 'mayRecord' | 'skillIds'
>;

type Selection = LinkShown & { skillIds?: string[] };

const pick = ({ activity, openIn, mayRecord, skillIds }: SentLink): Selection => ({
  ...(skillIds && { skillIds }),
  activity,
  openIn,
  mayRecord,
});

/** What an item's link is, and where it opens, as an author sent it. */
export function linkShown(content: ItemContentInput | LibraryContentInput): Selection {
  if (content.kind === 'lti' && content.activity === 'assessment') {
    return { activity: content.activity, skillIds: content.skillIds };
  }
  return content.kind === 'link' ? pick(content) : {};
}

/** The same as it is answered: only what a plain web page in a new tab does not have. */
export const toLinkShown = ({ activity, openIn, mayRecord, skillIds }: Selection): SentLink => ({
  ...(activity === 'assessment' && skillIds?.length && { skillIds }),
  ...(activity ? { activity } : {}),
  ...(openIn === 'frame' ? { openIn } : {}),
  ...(mayRecord ? { mayRecord } : {}),
});

export function toolContent(
  { ltiToolId: toolId, activity, skillIds }: Selection & { ltiToolId?: string | null },
  url: string,
): CourseContent | null {
  if (!toolId) {
    return null;
  }
  return {
    kind: 'lti',
    toolId,
    url,
    ...(activity === 'assessment' && { activity, ...(skillIds?.length && { skillIds }) }),
  };
}
