import { myNotifications } from '../../../_api/notifications';
import { readTeamRequests } from '../../../_api/team-requests';
import { learnerFailure, learnerPage, learnerTitle } from '../../_guard/learner-page';
import { Inbox } from './Inbox';
import { TeamRequests } from './TeamRequests';

export const generateMetadata = learnerTitle('Notifications');

export default learnerPage(async () => {
  const [result, team] = await Promise.all([myNotifications(), readTeamRequests()]);
  // The messages are of use without the requests, which an older API does not know.
  return result.ok ? (
    <Inbox first={result.data}>{team.ok && <TeamRequests waiting={team.data} />}</Inbox>
  ) : (
    learnerFailure(result.failure)
  );
});
