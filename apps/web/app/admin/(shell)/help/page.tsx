import { adminPage, adminTitle } from '../../_guard/admin-page';
import { HelpScreen } from './_screen/HelpScreen';
import { helpPage } from './_screen/load';

export const generateMetadata = adminTitle('help');

export default adminPage('help', () => helpPage((view) => <HelpScreen view={view} />));
