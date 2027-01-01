import type { RemotePage, RemotePageRequest, SelectOption } from '@open-lms/maker-ui';
import { statusLine } from '../_copy/people';
import { usePeopleSearch } from '../_pick/people-search';

const NOBODY: SelectOption = { value: '', label: 'None' };

/**
 * The colleagues to choose from: everyone but the person themselves. Who is deactivated is shown and
 * cannot be chosen. While there is one, "None" stands on top of the list.
 */
export function useManagerSearch(personId: string, hasOne: boolean) {
  const { loadPage, found } = usePeopleSearch();
  const optionOf = (option: SelectOption): SelectOption =>
    found(option.value)?.status === 'deactivated'
      ? { ...option, description: statusLine('deactivated'), disabled: true }
      : option;
  return async (request: RemotePageRequest): Promise<RemotePage> => {
    const page = await loadPage(request);
    const others = page.options.filter(({ value }) => value !== personId).map(optionOf);
    const isTop = hasOne && request.page === 1 && request.query.trim() === '';
    return { ...page, options: isTop ? [NOBODY, ...others] : others };
  };
}
