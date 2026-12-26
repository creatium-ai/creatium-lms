import { CourseLearnersQuery, LearnerStatus } from '@open-lms/contracts';
import { PROGRESS_PATH } from '../_list/list-state';

export const LEARNER_STATUSES = LearnerStatus.options;

/** The filter an address asks for. What it does not know shows everyone. */
export function statusOf(raw: unknown): LearnerStatus {
  const status = LearnerStatus.safeParse(raw);
  return status.success ? status.data : 'all';
}

/** One team with the teams below it, or one group. */
export interface Among {
  kind: 'team' | 'group';
  id: string;
}

/** The same with what is shown of it. Without a name while that could not be read. */
export interface ChosenAmong extends Among {
  name?: string;
  /** "a team in Sales / North" or "a group". */
  place?: string;
  /** Whether teams are below it, whose people count too. */
  below?: boolean;
  /** It is no longer there, or the person looking may not see it. */
  gone?: true;
}

const { unitId: TeamId, groupId: GroupId } = CourseLearnersQuery.shape;

/** Nobody has this id: a cut or mistyped one leaves an empty list, and never everyone. */
const NOT_ONE = '00000000-0000-0000-0000-000000000000';

/** The team or group an address asks for. An address with both has its team. */
export function amongOf(params: { team?: unknown; group?: unknown }): Among | null {
  if (params.team) {
    return { kind: 'team', id: TeamId.safeParse(params.team).data ?? NOT_ONE };
  }
  return params.group
    ? { kind: 'group', id: GroupId.safeParse(params.group).data ?? NOT_ONE }
    : null;
}

/** What the API calls the choice. */
export const amongQuery = (among: Among | null): { unitId?: string; groupId?: string } =>
  among === null ? {} : { [among.kind === 'team' ? 'unitId' : 'groupId']: among.id };

function withParam(base: string, name: string, value: string): string {
  const [path, query] = base.split('?');
  const params = new URLSearchParams(query);
  params.set(name, value);
  return `${path}?${params}`;
}

/** The same address with this filter, from the first page. Everyone needs no word for it. */
export const withStatus = (base: string, status: LearnerStatus): string =>
  status === 'all' ? base : withParam(base, 'status', status);

/** The same address for the people of one team or group. */
export const withAmong = (base: string, among: Among | null): string =>
  among === null ? base : withParam(base, among.kind, among.id);

/** One address for both pages that show the learners: whoever sees the list may open it. */
export const learnersFileHref = (
  courseId: string,
  status: LearnerStatus,
  among: Among | null = null,
): string =>
  withAmong(`${PROGRESS_PATH}/${encodeURIComponent(courseId)}/export?status=${status}`, among);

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
