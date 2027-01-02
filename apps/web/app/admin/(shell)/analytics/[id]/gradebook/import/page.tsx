import { CourseParams } from '@open-lms/contracts';
import { adminPage, adminTitle } from '../../../../../_guard/admin-page';
import { PageRefused } from '../../../../../_ui/pages';
import { MissingCourse } from '../../../../courses/_course/CourseScreen';
import { mayCorrect } from '../../../../courses/_gradebook/may-correct';
import { GRADE_FILE_TITLE as TITLE } from '../../../../courses/_grade-file/copy';
import { GradeFileScreen } from '../../../../courses/_grade-file/GradeFileScreen';
import { PROGRESS_PATH } from '../../../../courses/_list/list-state';

interface PageProps {
  params?: Promise<{ id?: string }>;
}

export const generateMetadata = adminTitle('analytics', { name: TITLE, mayOpen: mayCorrect });

export default adminPage('analytics', async ({ me }, props: PageProps | undefined) => {
  const { id } = (await props?.params) ?? {};
  const course = CourseParams.safeParse({ courseId: id });
  if (!course.success) {
    return <MissingCourse back={PROGRESS_PATH} />;
  }
  return mayCorrect(me) ? (
    <GradeFileScreen courseId={course.data.courseId} />
  ) : (
    <PageRefused label="Importing scores" />
  );
});
