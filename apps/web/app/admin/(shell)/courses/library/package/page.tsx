import { loadCategoryNames } from '../../../../../_api/courses';
import { adminPage, adminTitle } from '../../../../_guard/admin-page';
import { NewFileScreen } from '../../_own/NewFileScreen';

export const generateMetadata = adminTitle('library');

export default adminPage('library', async () => (
  <NewFileScreen kind="package" categories={await loadCategoryNames()} />
));
