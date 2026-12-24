import type { AddressParams } from '../../../_list/search-state';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { LibraryScreen } from '../_library/LibraryScreen';
import { librarySearchRefused, parseLibraryState } from '../_library/library-state';
import { loadLibrary } from '../_library/load';
import { hasOwn } from '../_list/load';

interface PageProps {
  searchParams?: Promise<AddressParams>;
}

export const generateMetadata = adminTitle('library');

export default adminPage('library', async (_, props: PageProps | undefined) => {
  const params = (await props?.searchParams) ?? {};
  const [view, isWithOwn] = await Promise.all([loadLibrary(parseLibraryState(params)), hasOwn()]);
  return (
    <LibraryScreen view={view} refusedSearch={librarySearchRefused(params)} hasOwn={isWithOwn} />
  );
});
