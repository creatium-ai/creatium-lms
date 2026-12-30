import { adminPage, adminTitle } from '../../../../_guard/admin-page';
import { FILE_TITLE } from '../../_copy/course-file';
import { CourseFileScreen } from '../../_file/CourseFileScreen';

export const generateMetadata = adminTitle('courses', { name: FILE_TITLE });

export default adminPage('courses', () => <CourseFileScreen />);
