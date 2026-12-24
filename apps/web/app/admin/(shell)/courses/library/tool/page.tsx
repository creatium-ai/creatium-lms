import { loadCategoryNames } from '../../../../../_api/courses';
import { adminPage, adminTitle } from '../../../../_guard/admin-page';
import type { AddressParams } from '../../_list/list-state';
import { loadToolChoices } from '../../_tool/load';
import { ToolCourseScreen } from '../../_tool/ToolCourseScreen';

interface PageProps {
  searchParams?: Promise<AddressParams>;
}

export const generateMetadata = adminTitle('library');

export default adminPage('library', async (_, props: PageProps | undefined) => {
  const [query, view, categories] = await Promise.all([
    props?.searchParams,
    loadToolChoices(),
    loadCategoryNames(),
  ]);
  const asked = typeof query?.tool === 'string' ? query.tool : null;
  return <ToolCourseScreen view={view} asked={asked} categories={categories} />;
});
