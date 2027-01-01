import {
  type CourseContent,
  type ItemContentInput,
  type LibraryContentInput,
} from '@open-lms/contracts';
import { type LinkShown } from '@open-lms/db';

type SentLink = Pick<
  Extract<ItemContentInput, { kind: 'link' }>,
  'activity' | 'openIn' | 'mayRecord'
>;

type Selection = LinkShown & { skillIds?: string[] };

const pick = ({ activity, openIn, mayRecord }: SentLink): LinkShown => ({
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
export const toLinkShown = ({ activity, openIn, mayRecord }: LinkShown): SentLink => ({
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

/** What has nothing of its own to open but the page that may be with it. */
export const isPageBeside = (kind: string | null): kind is 'scorm' | 'cmi5' | 'session' =>
  kind === 'scorm' || kind === 'cmi5' || kind === 'session';

/** Says that a package was made with H5P, which its kind alone does not tell. */
export const madeWith = <Content extends { kind: string } | null>(
  content: Content,
  format: 'h5p' | undefined,
): Content => (format && content?.kind === 'scorm' ? { ...content, format } : content);

/** A package that is done when it is opened has nothing in it that reports. */
export const packageContent = <Kind extends 'scorm' | 'cmi5' | 'session'>(
  kind: Kind,
  { pageId, completionRule }: { pageId?: string | null; completionRule: string | null },
) => ({
  kind,
  ...(pageId && { pageId }),
  ...(kind === 'scorm' && completionRule === 'on_open' && { untracked: true as const }),
});
