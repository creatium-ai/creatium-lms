import type { AddressParams } from '../../../../_list/search-state';
import { adminPage, adminTitle } from '../../../../_guard/admin-page';
import { libraryHasPackageItems } from '../../_library/load';
import { OwnScreen } from '../../_library/OwnScreen';
import { OWN_PATH, parseListState, searchRefused } from '../../_list/list-state';
import { loadList } from '../../_list/load';

interface PageProps {
  searchParams?: Promise<AddressParams>;
}

export const generateMetadata = adminTitle('library');

export default adminPage('library', async ({ me }, props: PageProps | undefined) => {
  const params = (await props?.searchParams) ?? {};
  const readsProgress = me.permissions.includes('progress.read');
  const [view, hasPackageItems] = await Promise.all([
    loadList(parseListState(params, OWN_PATH), readsProgress, true),
    libraryHasPackageItems(),
  ]);
  return (
    <OwnScreen
      view={view}
      hasPackageItems={hasPackageItems}
      refusedSearch={searchRefused(params)}
      deleted={params.deleted === '1'}
    />
  );
});
