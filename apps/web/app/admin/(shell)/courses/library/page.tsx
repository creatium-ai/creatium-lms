import { LibraryItemParams } from '@open-lms/contracts';
import { readParam, type AddressParams } from '../../../_list/search-state';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { LibraryScreen } from '../_library/LibraryScreen';
import { librarySearchRefused, parseLibraryState } from '../_library/library-state';
import { loadLibrary, loadLibraryCard } from '../_library/load';
import { hasOwn } from '../_list/load';

interface PageProps {
  searchParams?: Promise<AddressParams>;
}

export const generateMetadata = adminTitle('library');

export default adminPage('library', async (_, props: PageProps | undefined) => {
  const params = (await props?.searchParams) ?? {};
  const [view, isWithOwn, opened] = await Promise.all([
    loadLibrary(parseLibraryState(params)),
    hasOwn(),
    loadLibraryCard(readParam(LibraryItemParams.shape.libraryItemId, params.open)),
  ]);
  return (
    <LibraryScreen
      view={view}
      refusedSearch={librarySearchRefused(params)}
      hasOwn={isWithOwn}
      opened={opened}
    />
  );
});
