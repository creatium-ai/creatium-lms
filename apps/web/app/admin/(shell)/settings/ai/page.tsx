import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { loadPictures } from './_pictures/load';
import { loadAiProviders } from './_provider/load';
import { AiScreen } from './AiScreen';

export const generateMetadata = adminTitle('ai');

export default adminPage('ai', async () => {
  const [provider, pictures] = await Promise.all([loadAiProviders(), loadPictures()]);
  return <AiScreen provider={provider} pictures={pictures} />;
});
