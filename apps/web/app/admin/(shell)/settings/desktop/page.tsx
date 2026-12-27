import { desktopPage } from '../../../../_desktop/Page';
import { release } from '../../../../_desktop/release';
import { adminPage, adminTitle } from '../../../_guard/admin-page';

// The Company settings permission. No separate navigation item.
export const generateMetadata = adminTitle('general', {
  name: async () => (release() ? 'Desktop app' : 'Page not found'),
});
export default adminPage('general', () => desktopPage(true));
