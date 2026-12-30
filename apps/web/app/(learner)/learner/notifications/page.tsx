import { myNotifications } from '../../../_api/notifications';
import { learnerFailure, learnerPage, learnerTitle } from '../../_guard/learner-page';
import { Inbox } from './Inbox';

export const generateMetadata = learnerTitle('Notifications');

export default learnerPage(async () => {
  const result = await myNotifications();
  return result.ok ? <Inbox first={result.data} /> : learnerFailure(result.failure);
});
