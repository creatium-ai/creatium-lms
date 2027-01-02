import type { CollectionContent, ItemContentInput } from '@open-lms/contracts';
import type { ShownContent } from '../../../../_api/course-shape';
import { sentFiles } from './files-of';

const SENT_WHOLE = ['link', 'page', 'session', 'questions', 'assignment', 'poll'] as const;
type Whole = Extract<ShownContent, { kind: (typeof SENT_WHOLE)[number] }>;
const isSentWhole = (content: ShownContent): content is Whole =>
  SENT_WHOLE.some((kind) => kind === content.kind);

/** How groups do it is left out while it was never set, and where its set is gone: it stays. */
function sentCollection(
  { groups, ...form }: CollectionContent,
  was?: ShownContent,
): ItemContentInput {
  if (groups?.setId) {
    return { ...form, groups: { mode: groups.mode, setId: groups.setId } };
  }
  const isUndone = !groups && was?.kind === 'collection' && was.groups !== undefined;
  return isUndone ? { ...form, groups: null } : form;
}

/**
 * What an item opens as it is sent. An upload changes by another one: only its page is sent. `was`
 * is what it opens as it is stored.
 */
export function sentContent(
  content: ShownContent,
  was?: ShownContent,
): ItemContentInput | undefined {
  if (isSentWhole(content)) {
    return content;
  }
  if (content.kind === 'collection') {
    return sentCollection(content, was);
  }
  if (content.kind === 'file') {
    return sentFiles(content);
  }
  if (content.kind === 'scorm' && content.pageId) {
    return { kind: content.kind, pageId: content.pageId };
  }
  if (content.kind === 'lti') {
    const { url, ...tool } = content;
    return url === '' ? tool : content;
  }
  if (content.kind !== 'video') {
    return undefined;
  }
  const { file: _file, url, ...video } = content;
  // Without an address the file stays, and its length was read from it.
  return url === null
    ? { kind: 'video', completionPercent: content.completionPercent, durationSeconds: null }
    : { ...video, url };
}
