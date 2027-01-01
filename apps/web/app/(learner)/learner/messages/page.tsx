import { myConversations } from '../../../_api/messages';
import { learnerFailure, learnerPage, learnerTitle } from '../../_guard/learner-page';
import { ConversationList } from './ConversationList';
import { TITLE } from './words';

export const generateMetadata = learnerTitle(TITLE);

export default learnerPage(async () => {
  const result = await myConversations();
  return result.ok ? <ConversationList first={result.data} /> : learnerFailure(result.failure);
});
