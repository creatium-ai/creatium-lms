import { CourseLearnersQuery, LearnerStatus, type LearnerFileField } from '@open-lms/contracts';
import { PROGRESS_PATH, type AddressParams } from '../_list/list-state';

export const LEARNER_STATUSES = LearnerStatus.options;

/** The filter an address asks for. What it does not know shows everyone. */
export function statusOf(raw: unknown): LearnerStatus {
  const status = LearnerStatus.safeParse(raw);
  return status.success ? status.data : 'all';
}

/** What each is called in the address, and what the API calls it. */
const ID_NAMES = {
  team: 'unitId',
  group: 'groupId',
  /** A group of the course itself. */
  coursegroup: 'courseGroupId',
  /** Several of those under one name. */
  groupset: 'courseGroupSetId',
} as const;
type AmongKind = keyof typeof ID_NAMES;
const KINDS = Object.keys(ID_NAMES) as AmongKind[];

/** One team with the teams below it, one group, or one group or set of groups of the course. */
export interface Among {
  kind: AmongKind;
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

/** Nobody has this id, so what names no one team or group leaves an empty list, never everyone. */
const NOT_ONE = '00000000-0000-0000-0000-000000000000';

/**
 * The team or group an address asks for: null only where it names none. One that is empty, cut
 * short or there twice is nobody's, and so are two of them together. The page and its file both
 * read the address here.
 */
export function amongOf(params: AddressParams): Among | null {
  const [kind, ...more] = KINDS.filter((one) => params[one] !== undefined);
  if (kind === undefined) {
    return null;
  }
  const asked = CourseLearnersQuery.shape[ID_NAMES[kind]].safeParse(params[kind]);
  return { kind, id: (more.length === 0 ? asked.data : undefined) ?? NOT_ONE };
}

/** What the API calls the choice. */
export const amongQuery = (
  among: Among | null,
): Partial<Record<(typeof ID_NAMES)[AmongKind], string>> =>
  among === null ? {} : { [ID_NAMES[among.kind]]: among.id };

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
export function learnersFileHref(
  courseId: string,
  status: LearnerStatus,
  among: Among | null = null,
  fields?: readonly LearnerFileField[],
): string {
  const path = `${PROGRESS_PATH}/${encodeURIComponent(courseId)}/export?status=${status}`;
  const href = withAmong(path, among);
  return fields ? withParam(href, 'fields', fields.join(',')) : href;
}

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
