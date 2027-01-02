import { adminPage, adminTitle } from '../../../../_guard/admin-page';
import { ADD } from '../_copy';
import { BadgeScreen } from '../_screen/BadgeScreen';
import { loadFormData } from '../_state/form-data';

export const generateMetadata = adminTitle('badges', { name: ADD });

export default adminPage('badges', async () => (
  <BadgeScreen badge={null} people={null} {...await loadFormData()} />
));
