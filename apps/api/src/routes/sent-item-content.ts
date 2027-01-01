import { type ItemContentInput } from '@open-lms/contracts';
import { type ItemContentValues, type KeptFile } from '@open-lms/db';
import { toAssignmentValues } from './assignment-values.js';
import { toCollectionValues } from './collection-values.js';
import { toContentValues } from './course-shapes.js';
import { toFileValues } from './file-values.js';
import { linkShown } from './link-shown.js';
import { toPageValues } from './page-values.js';
import { toPollValues } from './poll-values.js';
import { toQuestionSetValues } from './question-set-values.js';
import { SESSION_VALUES } from './session-shapes.js';

type Kept = { kind: 'page' | 'scorm' | 'file' | 'session' | 'questions' | 'collection' };
type Asked = { kind: 'poll' | 'assignment' };
type Addressed = Exclude<ItemContentInput, Kept | Asked>;

/** What its author wrote for learners to answer or hand in. */
const toAsked = (content: Extract<ItemContentInput, Asked>): ItemContentValues =>
  content.kind === 'poll' ? toPollValues(content) : toAssignmentValues(content);

/** A video, or what is at an address. */
function toAddressed(content: Addressed): ItemContentValues | KeptFile {
  const { kind, url } = content;
  // Only a video may leave its address out to keep something: the file it has.
  if (kind === 'video' && (url ?? null) === null) {
    return { kind, completionPercent: content.completionPercent };
  }
  // A tool without an address takes that of the tool.
  return { ...toContentValues(content), ...linkShown(content), kind, contentUrl: url ?? '' };
}

/** What a lesson is to open, as its author sent it, in columns. */
export function toItemContent(content: ItemContentInput): ItemContentValues | KeptFile {
  if (content.kind === 'page' || content.kind === 'scorm') {
    return toPageValues(content);
  }
  if (content.kind === 'file') {
    return toFileValues(content);
  }
  if (content.kind === 'session') {
    return SESSION_VALUES;
  }
  if (content.kind === 'questions') {
    return toQuestionSetValues(content);
  }
  if (content.kind === 'collection') {
    return toCollectionValues(content);
  }
  return content.kind === 'poll' || content.kind === 'assignment'
    ? toAsked(content)
    : toAddressed(content);
}
