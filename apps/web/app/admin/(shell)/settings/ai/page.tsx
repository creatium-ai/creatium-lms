import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { loadExplanations } from './_explanations/load';
import { loadPictures } from './_pictures/load';
import { loadAiProviders } from './_provider/load';
import { AiScreen } from './AiScreen';

export const generateMetadata = adminTitle('ai');

export default adminPage('ai', async () => {
  const [provider, pictures, explanations] = await Promise.all([
    loadAiProviders(),
    loadPictures(),
    loadExplanations(),
  ]);
  return <AiScreen {...{ provider, pictures, explanations }} />;
});
