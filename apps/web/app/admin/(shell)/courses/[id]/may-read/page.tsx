import type { Me } from '../../../../../_api/me';
import { adminPage, adminTitle } from '../../../../_guard/admin-page';
import { PageRefused } from '../../../../_ui/pages';
import { courseName } from '../../_course/title';
import { TITLE } from '../../_mayread/copy';
import { loadMayReadPage, mayDecide } from '../../_mayread/load';
import { MayReadScreen } from '../../_mayread/MayReadScreen';

interface PageProps {
  params?: Promise<{ id?: string }>;
}

const mayRead = (me: Me) => mayDecide(me.permissions);

export const generateMetadata = adminTitle('courses', { name: courseName, mayOpen: mayRead });

export default adminPage('courses', async ({ me }, props: PageProps | undefined) => {
  if (!mayRead(me)) {
    return <PageRefused label={TITLE} />;
  }
  const params = await props?.params;
  return <MayReadScreen view={await loadMayReadPage(params?.id)} />;
});
