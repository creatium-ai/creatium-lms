import { loadCategoryNames } from '../../../../../_api/courses';
import { adminPage, adminTitle } from '../../../../_guard/admin-page';
import { abilitiesOf } from '../../_course/abilities';
import { CourseScreen } from '../../_course/CourseScreen';
import { loadCourseView } from '../../_course/load';
import { courseName } from '../../_course/title';
import { loadMaking } from '../../_cover/load-making';
import { CourseForm } from '../../_form/CourseForm';
import { seenFormOf } from '../../_form/seen-form';
import { loadSilentTools } from '../../_tool/silent';

interface PageProps {
  params?: Promise<{ id?: string }>;
}

export const generateMetadata = adminTitle('courses', { name: courseName });

export default adminPage('courses', async ({ me }, props: PageProps | undefined) => {
  const view = await loadCourseView((await props?.params)?.id);
  if (view.kind !== 'course') {
    const abilities = abilitiesOf(me.permissions);
    return <CourseScreen view={view} learners={null} abilities={abilities} mark={null} />;
  }
  const [categories, silentTools, madePicture] = await Promise.all([
    loadCategoryNames(),
    loadSilentTools(view.course),
    loadMaking(view.course.id),
  ]);
  return (
    <CourseForm
      {...seenFormOf(view.course)}
      categories={categories}
      silentTools={silentTools}
      madePicture={madePicture}
    />
  );
});
