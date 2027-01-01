import type { ShownContent } from '../../../../_api/course-shape';

type Whole = Extract<ShownContent, { kind: 'link' | 'page' | 'assignment' | 'poll' }>;

/** Whether a lesson is sent with everything it is: nothing of it was uploaded. */
export const isSentWhole = (content: ShownContent): content is Whole =>
  ['link', 'page', 'assignment', 'poll'].includes(content.kind);
