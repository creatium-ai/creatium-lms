import { adminPage, adminTitle } from '../../../_guard/admin-page';
import type { AddressParams } from '../../../_list/search-state';
import { DELETED_COPY } from '../_deleted/copy';
import { deletedSearchRefused, parseDeletedState } from '../_deleted/deleted-state';
import { DeletedScreen } from '../_deleted/DeletedScreen';
import { loadDeleted } from '../_deleted/load';

interface PageProps {
  searchParams?: Promise<AddressParams>;
}

export const generateMetadata = adminTitle('courses', { name: DELETED_COPY.title });

export default adminPage('courses', async (_, props: PageProps | undefined) => {
  const params = (await props?.searchParams) ?? {};
  const view = await loadDeleted(parseDeletedState(params));
  return <DeletedScreen view={view} refusedSearch={deletedSearchRefused(params)} />;
});
