import { fetchCreatium } from '../../../../_api/creatium';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { CreatiumScreen } from './CreatiumScreen';

export const generateMetadata = adminTitle('creatium');

export default adminPage('creatium', async () => {
  const settings = await fetchCreatium();
  return <CreatiumScreen view={settings.ok ? settings.data : null} />;
});
