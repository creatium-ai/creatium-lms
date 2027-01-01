import { type ItemContentInput } from '@open-lms/contracts';
import { type ItemContentValues, type KeptFile } from '@open-lms/db';
import { toAssignmentValues } from './assignment-values.js';
import { toContentValues } from './course-shapes.js';
import { toFileValues } from './file-values.js';
import { linkShown } from './link-shown.js';
import { toPageValues } from './page-values.js';
import { toPollValues } from './poll-values.js';

/** What a lesson that was sent plays, as it is stored. */
export function toItemContent(content: ItemContentInput): ItemContentValues | KeptFile {
  if (content.kind === 'page' || content.kind === 'scorm') {
    return toPageValues(content);
  }
  if (content.kind === 'file') {
    return toFileValues(content);
  }
  if (content.kind === 'poll') {
    return toPollValues(content);
  }
  if (content.kind === 'assignment') {
    return toAssignmentValues(content);
  }
  const { kind, url } = content;
  // Only a video may leave its address out to keep something: the file it has.
  if (kind === 'video' && (url ?? null) === null) {
    return { kind, completionPercent: content.completionPercent };
  }
  // A tool without an address takes that of the tool.
  return { ...toContentValues(content), ...linkShown(content), kind, contentUrl: url ?? '' };
}
