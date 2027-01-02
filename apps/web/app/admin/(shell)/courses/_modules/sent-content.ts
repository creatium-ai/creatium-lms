import type { ItemContentInput } from '@open-lms/contracts';
import type { ShownContent } from '../../../../_api/course-shape';

const SENT_WHOLE = ['link', 'page', 'session', 'questions', 'collection'] as const;
type Whole = Extract<ShownContent, { kind: (typeof SENT_WHOLE)[number] }>;
const isSentWhole = (content: ShownContent): content is Whole =>
  SENT_WHOLE.some((kind) => kind === content.kind);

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
