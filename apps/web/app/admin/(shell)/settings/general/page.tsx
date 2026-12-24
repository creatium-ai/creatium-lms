import { fetchSetup } from '../../../../_api/setup';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { problemOf } from '../../../_list/problem';
import { GeneralProblem, GeneralScreen } from './GeneralScreen';

export const generateMetadata = adminTitle('general');

export default adminPage('general', async ({ me, entry }) => {
  const setup = await fetchSetup();
  return setup.ok ? (
    <GeneralScreen entry={entry} organisationId={me.organisationId} setup={setup.data} />
  ) : (
    <GeneralProblem entry={entry} problem={problemOf(setup)} />
  );
});
