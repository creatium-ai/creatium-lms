import { CourseParams } from '@open-lms/contracts';
import { adminPage, adminTitle } from '../../../../_guard/admin-page';
import type { AddressParams } from '../../../../_list/search-state';
import { gradebookSearchRefused, parseGradebook } from '../../../courses/_gradebook/address';
import { GradebookScreen } from '../../../courses/_gradebook/GradebookScreen';
import { loadGradebook } from '../../../courses/_gradebook/load';
import { mayCorrect } from '../../../courses/_gradebook/may-correct';

interface PageProps {
  params?: Promise<{ id?: string }>;
  searchParams?: Promise<AddressParams>;
}

export const generateMetadata = adminTitle('analytics', { name: 'Gradebook' });

export default adminPage('analytics', async ({ me }, props: PageProps | undefined) => {
  const [params, query = {}] = await Promise.all([props?.params, props?.searchParams]);
  const course = CourseParams.safeParse({ courseId: params?.id });
  const courseId = course.success ? course.data.courseId : null;
  return (
    <GradebookScreen
      courseId={courseId}
      view={
        courseId === null
          ? { kind: 'missing' }
          : await loadGradebook(courseId, parseGradebook(query))
      }
      refusedSearch={gradebookSearchRefused(query)}
      everyone={me.permissions.includes('progress.read')}
      mayCorrect={mayCorrect(me)}
    />
  );
});
