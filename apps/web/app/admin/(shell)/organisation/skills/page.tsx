import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { PageRefused } from '../../../_ui/pages';
import { Catalog } from '../_parts/Catalog';
export const generateMetadata = adminTitle('organisation');
export default adminPage('organisation', ({ me }) =>
  me.permissions.includes('org.manage') ? <Catalog view="skills" /> : <PageRefused label="Teams" />,
);
