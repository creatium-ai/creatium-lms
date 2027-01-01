import type { ItemContentInput } from '@open-lms/contracts';
import type { ShownContent } from '../../../../_api/course-shape';

type Whole = Extract<ShownContent, { kind: 'link' | 'page' | 'collection' }>;
const isSentWhole = (content: ShownContent): content is Whole =>
  content.kind === 'link' || content.kind === 'page' || content.kind === 'collection';

/** What an item opens as it is sent. An upload changes by another one: only its page is sent. */
export function sentContent(content: ShownContent): ItemContentInput | undefined {
  if (isSentWhole(content)) {
    return content;
  }
  if (content.kind === 'file') {
    return { kind: 'file', fileId: content.file.fileId };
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
