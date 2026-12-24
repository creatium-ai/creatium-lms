import type { AddressParams } from '../../../../_list/search-state';
import { adminPage, adminTitle } from '../../../../_guard/admin-page';
import { CoursesScreen } from '../../_list/CoursesScreen';
import { OWN_PATH, parseListState, searchRefused } from '../../_list/list-state';
import { loadList } from '../../_list/load';

interface PageProps {
  searchParams?: Promise<AddressParams>;
}

export const generateMetadata = adminTitle('library');

export default adminPage('library', async ({ me }, props: PageProps | undefined) => {
  const params = (await props?.searchParams) ?? {};
  const readsProgress = me.permissions.includes('progress.read');
  const view = await loadList(parseListState(params, OWN_PATH), readsProgress, true);
  return (
    <CoursesScreen
      area="own"
      view={view}
      refusedSearch={searchRefused(params)}
      deleted={params.deleted === '1'}
    />
  );
});
