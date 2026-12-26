import { redirect } from 'next/navigation';
import { listCaptions } from '../../../../../_api/video-captions';
import { adminPage, adminTitle } from '../../../../_guard/admin-page';
import { CaptionsScreen } from '../../_captions/CaptionsScreen';
import { abilitiesOf } from '../../_course/abilities';
import { CourseScreen } from '../../_course/CourseScreen';
import { loadCourseView } from '../../_course/load';
import { coursePath } from '../../_course/model';
import { courseName } from '../../_course/title';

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
  const { id, title, content } = view.course;
  const file = content?.kind === 'video' ? content.file : null;
  if (file === null) {
    redirect(coursePath(id));
  }
  const captions = await listCaptions(file.videoId);
  return (
    <CaptionsScreen
      // Another file in its place has captions of its own.
      key={file.videoId}
      course={{ id, title }}
      videoId={file.videoId}
      languages={captions.ok ? captions.data.languages : null}
    />
  );
});
