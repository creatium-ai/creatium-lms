import { desktopPage } from '../../../../../_desktop/Page';
import { release } from '../../../../../_desktop/release';
import { adminPage, adminTitle } from '../../../../_guard/admin-page';

const pageName = async () => (release() ? 'Desktop app' : 'Page not found');

export const generateMetadata = adminTitle('general', { name: pageName });
export default adminPage('general', () => desktopPage(true));
