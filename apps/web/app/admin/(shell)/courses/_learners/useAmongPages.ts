import type { RemotePage, RemotePageRequest, SelectOption } from '@open-lms/maker-ui';
import { useAudiencePages } from '../_assigned/useAudiencePages';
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

/** The teams, and the groups for who may see them, page by page. */
export function useAmongPages(chosen: ChosenAmong | null, groups: boolean) {
  const { loadPage: search, found } = useAudiencePages({ groups });
  const loadPage = async (request: RemotePageRequest): Promise<RemotePage> => {
    const page = await search(request);
    if (request.query.trim() !== '') {
      return page;
    }
    const lead = request.page === 1 ? leading(chosen) : [];
    const rest = page.options.filter(({ value }) => !chosen?.name || value !== chosen.id);
    return { ...page, options: [...lead, ...rest] };
  };
  /** Null for everyone, nothing for a value that was never listed. */
  const among = (value: string): Among | null | undefined => {
    const audience = found(value);
    if (value === EVERYONE) {
      return null;
    }
    return audience && { kind: audience.kind === 'unit' ? 'team' : 'group', id: audience.id };
  };
  return { loadPage, among };
}
