import { readConversation } from '../../../../_api/messages';
import { learnerFailure, learnerPage, learnerTitle } from '../../../_guard/learner-page';
import { TITLE } from '../words';
import { Conversation } from './Conversation';

interface Props {
  params: Promise<{ conversationId: string }>;
}

export const generateMetadata = learnerTitle<Props>(() => Promise.resolve(TITLE));

export default learnerPage<Props>(async (_who, { params }) => {
  const { conversationId } = await params;
  const result = await readConversation(conversationId);
  return result.ok ? (
    <Conversation key={conversationId} id={conversationId} first={result.data} />
  ) : (
    learnerFailure(result.failure)
  );
});
