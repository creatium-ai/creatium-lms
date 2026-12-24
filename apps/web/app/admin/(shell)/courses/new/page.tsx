import { loadCategoryNames } from '../../../../_api/courses';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { ownerOf } from '../_new/kept-course';
import { NewCourse } from '../_new/NewCourse';

export const generateMetadata = adminTitle('courses');

export default adminPage('courses', async ({ me }) => {
  return <NewCourse owner={ownerOf(me)} categories={await loadCategoryNames()} />;
});
