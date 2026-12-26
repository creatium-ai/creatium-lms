import { LearnerStatus } from '@open-lms/contracts';
import { PROGRESS_PATH } from '../_list/list-state';

export const LEARNER_STATUSES = LearnerStatus.options;

/** The filter an address asks for. What it does not know shows everyone. */
export function statusOf(raw: unknown): LearnerStatus {
  const status = LearnerStatus.safeParse(raw);
  return status.success ? status.data : 'all';
}

/** The same address with this filter, from the first page. Everyone needs no word for it. */
export function withStatus(base: string, status: LearnerStatus): string {
  const [path = base, query] = base.split('?');
  const params = new URLSearchParams(query);
  if (status !== 'all') {
    params.set('status', status);
  }
  return params.size === 0 ? path : `${path}?${params}`;
}

/** One address for both pages that show the learners: whoever sees the list may open it. */
export const learnersFileHref = (courseId: string, status: LearnerStatus): string =>
  `${PROGRESS_PATH}/${encodeURIComponent(courseId)}/export?status=${status}`;

const LONGEST = 80;
const NO_NAME = 'learners';
// What Windows takes in no file name. A dot at either end hides the file or is lost.
const NOT_IN_A_NAME = /[\\/:*?"<>|\p{Cc}\s]+/gu;
const ENDS = /^[. ]+|[. ]+$/g;

/** What a file holds, in words, as the start of its name. */
export function fileNameOf(words: string): string {
  const plain = words.replaceAll(NOT_IN_A_NAME, ' ').replaceAll(ENDS, '');
  return [...plain].slice(0, LONGEST).join('').trimEnd() || NO_NAME;
}
