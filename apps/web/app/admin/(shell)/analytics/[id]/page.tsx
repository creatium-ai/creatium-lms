import { CourseParams } from '@open-lms/contracts';
import { fetchLessonReport } from '../../../../_api/courses';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { abilitiesOf } from '../../courses/_course/abilities';
import { loadHandIns } from '../../courses/_hand-ins/load';
import { amongOf, amongQuery } from '../../courses/_learners/learner-filter';
import { loadLearners, type LearnersView } from '../../courses/_learners/load';
import type { AddressParams } from '../../courses/_list/list-state';
import { loadReportTitle } from '../../courses/_report/load';
import { loadSessions } from '../../courses/_sessions/load';
import { ReportScreen } from '../../courses/_report/ReportScreen';

interface PageProps {
  params?: Promise<{ id?: string }>;
  searchParams?: Promise<AddressParams>;
}

export const generateMetadata = adminTitle('analytics');

function lessonsFor(id: string, view: LearnersView) {
  if (view.kind !== 'learners' || view.among?.gone) {
    return null;
  }
  return fetchLessonReport(id, { status: view.status, ...amongQuery(view.among ?? null) });
}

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
  const [title, view, sessions, handIns] = await Promise.all([
    loadReportTitle(id, query?.course),
    loadLearners(id, query?.after, query?.status, amongOf(query ?? {})),
    loadSessions(id),
    loadHandIns(id),
  ]);
  const lessons = lessonsFor(id, view);
  return <ReportScreen report={{ id, title, view, lessons, sessions, handIns }} {...viewer} />;
});
