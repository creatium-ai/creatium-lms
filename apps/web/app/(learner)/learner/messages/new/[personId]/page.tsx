import { redirect } from 'next/navigation';
import { messagePerson } from '../../../../../_api/messages';
import { learnerFailure, learnerPage, learnerTitle } from '../../../../_guard/learner-page';
import { conversationPath } from '../../../../_ui/routes';
import { NEW } from '../../words';
import { FirstMessage } from './FirstMessage';

interface Props {
  params: Promise<{ personId: string }>;
}

export const generateMetadata = learnerTitle<Props>(() => Promise.resolve(NEW));

export default learnerPage<Props>(async (_who, { params }) => {
  const result = await messagePerson((await params).personId);
  if (!result.ok) {
    return learnerFailure(result.failure);
  }
  const { conversationId, ...person } = result.data;
  if (conversationId !== null) {
    redirect(conversationPath(conversationId));
  }
  return <FirstMessage person={person} />;
});
