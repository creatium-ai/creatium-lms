import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { FieldsScreen } from './_screen/FieldsScreen';
import { loadFields } from './_state/load';

export const generateMetadata = adminTitle('people-fields');

export default adminPage('people-fields', async ({ entry }) => (
  <FieldsScreen entry={entry} view={await loadFields()} />
));
