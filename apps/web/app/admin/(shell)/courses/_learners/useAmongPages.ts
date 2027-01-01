import type { RemotePage, RemotePageRequest, SelectOption } from '@open-lms/maker-ui';
import { useRef } from 'react';
import { useAudiencePages } from '../_assigned/useAudiencePages';
import { readCourseGroupsAction } from '../_groups/actions';
import { chosenIn } from './in-course';
import type { Among, ChosenAmong } from './learner-filter';
import { AMONG_COPY as C, placeLine } from './learners-copy';

/** The choice that takes the filter away. */
const EVERYONE = 'everyone';

/** The first page before anything is typed: the way back to everyone, then what is chosen now. */
const leading = (chosen: ChosenAmong | null): SelectOption[] => [
  { value: EVERYONE, label: C.everyone },
  ...(chosen?.name
    ? [{ value: chosen.id, label: chosen.name, description: placeLine(chosen) }]
    : []),
];

/** The groups of the course itself. An API from before it had any knows no such page. */
async function inCourse(courseId: string | undefined): Promise<ChosenAmong[]> {
  const answer = courseId ? await readCourseGroupsAction(courseId) : null;
  if (answer?.kind === 'refused' && answer.why !== 'gone') {
    throw new Error('search failed');
  }
  return answer?.kind === 'ok' ? chosenIn(answer.data) : [];
}

const optionOf = (one: ChosenAmong): SelectOption => ({
  value: one.id,
  label: one.name ?? '',
  description: placeLine(one),
});

/**
 * The groups of the course, all on the first page, then the teams, and the groups of the company
 * for who may see them, page by page.
 */
export function useAmongPages(chosen: ChosenAmong | null, groups: boolean, courseId?: string) {
  const { loadPage: search, found } = useAudiencePages({ groups });
  const own = useRef<ChosenAmong[]>([]);
  const ownOn = async ({ page, query }: RemotePageRequest): Promise<SelectOption[]> => {
    if (page > 1) {
      return [];
    }
    own.current = await inCourse(courseId);
    const text = query.trim().toLowerCase();
    return own.current.filter(({ name }) => name?.toLowerCase().includes(text)).map(optionOf);
  };
  const loadPage = async (request: RemotePageRequest): Promise<RemotePage> => {
    const [mine, page] = await Promise.all([ownOn(request), search(request)]);
    const options = [...mine, ...page.options];
    if (request.query.trim() !== '') {
      return { ...page, options };
    }
    const lead = request.page === 1 ? leading(chosen) : [];
    const rest = options.filter(({ value }) => !chosen?.name || value !== chosen.id);
    return { ...page, options: [...lead, ...rest] };
  };
  /** Null for everyone, nothing for a value that was never listed. */
  const among = (value: string): Among | null | undefined => {
    if (value === EVERYONE) {
      return null;
    }
    const mine = own.current.find(({ id }) => id === value);
    if (mine) {
      return { kind: mine.kind, id: mine.id };
    }
    const audience = found(value);
    return audience && { kind: audience.kind === 'unit' ? 'team' : 'group', id: audience.id };
  };
  return { loadPage, among };
}
