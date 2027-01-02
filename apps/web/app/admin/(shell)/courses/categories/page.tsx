import type { Me } from '../../../../_api/me';
import { loadCategoryNames } from '../../../../_api/courses';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { first, type AddressParams } from '../../../_list/search-state';
import { PageRefused } from '../../../_ui/pages';
import { CategoryRulesScreen } from '../_category-rules/CategoryRulesScreen';
import { CATEGORY_COPY } from '../_category-rules/copy';
import { loadCategoryRules } from '../_category-rules/load';
import { abilitiesOf } from '../_course/abilities';

interface PageProps {
  searchParams?: Promise<AddressParams>;
}

// The menu entry asks for making courses; assigning them needs more, so this page checks that itself.
const mayAssign = (me: Me): boolean => abilitiesOf(me.permissions).enrol;

const TITLE = CATEGORY_COPY.title;

export const generateMetadata = adminTitle('courses', { name: TITLE, mayOpen: mayAssign });

export default adminPage('courses', async ({ me }, props: PageProps | undefined) => {
  if (!mayAssign(me)) {
    return <PageRefused label={TITLE} />;
  }
  const asked = first(((await props?.searchParams) ?? {}).category);
  const [view, categories] = await Promise.all([loadCategoryRules(), loadCategoryNames()]);
  const opened = categories.find((name) => name === asked);
  return <CategoryRulesScreen view={view} categories={categories} opened={opened} />;
});
