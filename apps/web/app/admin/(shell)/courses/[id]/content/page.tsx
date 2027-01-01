import { redirect } from 'next/navigation';
import { loadGroupSets } from '../../../../../_api/course-groups';
import { listVideoUploads } from '../../../../../_api/video-uploads';
import { adminPage, adminTitle } from '../../../../_guard/admin-page';
import { abilitiesOf } from '../../_course/abilities';
import { CourseScreen } from '../../_course/CourseScreen';
import { loadCourseView } from '../../_course/load';
import { coursePath } from '../../_course/model';
import { courseName } from '../../_course/title';
import { ContentScreen } from '../../_modules/ContentScreen';
import { loadModules } from '../../_modules/load';
import { ownerOf } from '../../_new/kept-course';
import { isWhole } from '../../_upload/place';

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
  const { id, title, published, inOrder } = view.course;
  // Without these lists the modules can still be changed.
  const [content, open, sets] = await Promise.all([
    loadModules(view.course),
    listVideoUploads(id),
    loadGroupSets(id),
  ]);
  if (content.kind === 'whole') {
    redirect(coursePath(id));
  }
  return (
    <ContentScreen
      course={{ id, title, published, inOrder }}
      owner={ownerOf(me)}
      view={content}
      groupSets={sets.ok ? sets.data.items : []}
      uploads={open.ok ? open.data.items.filter((upload) => !isWhole(upload)) : []}
    />
  );
});
