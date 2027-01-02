import { adminPage, adminTitle } from '../../_guard/admin-page';
import { abilitiesOf } from './_course/abilities';
import { Asked } from './_joining/Asked';
import { loadAsked } from './_joining/load-asked';
import { CoursesScreen } from './_list/CoursesScreen';
import { parseListState, searchRefused, type AddressParams } from './_list/list-state';
import { loadList } from './_list/load';

interface PageProps {
  searchParams?: Promise<AddressParams>;
}

export const generateMetadata = adminTitle('courses');

export default adminPage('courses', async ({ me }, props: PageProps | undefined) => {
  const params = (await props?.searchParams) ?? {};
  const asked = loadAsked(me);
  const view = await loadList(parseListState(params), me.permissions.includes('progress.read'));
  return (
    <CoursesScreen
      view={view}
      refusedSearch={searchRefused(params)}
      deleted={params.deleted === '1'}
      mayAssign={abilitiesOf(me.permissions).enrol}
      said={<Asked asked={asked} />}
    />
  );
});
