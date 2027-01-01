import { adminPage, adminTitle } from '../../../../_guard/admin-page';
import { ADD } from '../_copy';
import { PolicyScreen } from '../_screen/PolicyScreen';

export const generateMetadata = adminTitle('policies', { name: ADD });

export default adminPage('policies', () => <PolicyScreen policy={null} people={null} />);
