import { adminPage, adminTitle } from '../../../../_guard/admin-page';
import { MOODLE_TITLE } from '../../_copy/moodle';
import { MoodleImport } from '../../_moodle/MoodleImport';

export const generateMetadata = adminTitle('courses', { name: MOODLE_TITLE });

export default adminPage('courses', () => <MoodleImport />);
