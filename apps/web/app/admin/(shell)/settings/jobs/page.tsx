import { fetchJobs } from '../../../../_api/jobs';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { PageRefused } from '../../../_ui/pages';
import { SettingsPageTop, SettingsStack } from '../../../_ui/settings';
import { Jobs, JobsUnavailable } from './Jobs';

export const generateMetadata = adminTitle('jobs');

export default adminPage('jobs', async ({ entry }) => {
  const answer = await fetchJobs();
  if (!answer.ok && ['forbidden', 'signed_out', 'account'].includes(answer.kind)) {
    return <PageRefused label={entry.label} />;
  }
  return (
    <SettingsStack>
      <SettingsPageTop entry={entry} />
      {answer.ok ? <Jobs items={answer.data.items} /> : <JobsUnavailable />}
    </SettingsStack>
  );
});
