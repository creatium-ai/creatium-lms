import { CourseParams } from '@open-lms/contracts';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { abilitiesOf } from '../../courses/_course/abilities';
import { amongOf } from '../../courses/_learners/learner-filter';
import { loadLearners } from '../../courses/_learners/load';
import type { AddressParams } from '../../courses/_list/list-state';
import { loadReportTitle } from '../../courses/_report/load';
import { ReportScreen } from '../../courses/_report/ReportScreen';

interface PageProps {
  params?: Promise<{ id?: string }>;
  searchParams?: Promise<AddressParams>;
}

export const generateMetadata = adminTitle('analytics');

export default adminPage('analytics', async ({ me }, props: PageProps | undefined) => {
  const [params, query] = await Promise.all([props?.params, props?.searchParams]);
  const viewer = {
    abilities: abilitiesOf(me.permissions),
    everyone: me.permissions.includes('progress.read'),
  };
  const course = CourseParams.safeParse({ courseId: params?.id });
  if (!course.success) {
    return <ReportScreen report={null} {...viewer} />;
  }
  const id = course.data.courseId;
  const [title, view] = await Promise.all([
    loadReportTitle(id, query?.course),
    loadLearners(id, query?.after, query?.status, amongOf(query ?? {})),
  ]);
  return <ReportScreen report={{ id, title, view }} {...viewer} />;
});
