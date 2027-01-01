import { fetchRequestSettings } from '../../../../_api/course-requests';
import { fetchSetup } from '../../../../_api/setup';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { problemOf } from '../../../_list/problem';
import { RequestsCard } from './_requests/RequestsCard';
import { GeneralProblem, GeneralScreen } from './GeneralScreen';

export const generateMetadata = adminTitle('general');

export default adminPage('general', async ({ me, entry }) => {
  const [setup, requests] = await Promise.all([fetchSetup(), fetchRequestSettings()]);
  return setup.ok ? (
    <GeneralScreen entry={entry} organisationId={me.organisationId} setup={setup.data}>
      <RequestsCard saved={requests.ok ? requests.data.managersAnswer : null} />
    </GeneralScreen>
  ) : (
    <GeneralProblem entry={entry} problem={problemOf(setup)} />
  );
});
