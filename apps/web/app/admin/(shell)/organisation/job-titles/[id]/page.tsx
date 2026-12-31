import { adminPage, adminTitle } from '../../../../_guard/admin-page';
import { PageRefused } from '../../../../_ui/pages';
import { BackTo } from '../../../people/_person/BackTo';
import { loadMembers } from '../../_job/loadPages';
import { JobScreen } from '../../_job/JobScreen';

export const generateMetadata = adminTitle('organisation');
interface Props {
  params: Promise<{ id: string }>;
}
export default adminPage('organisation', async ({ me }, props: Props | undefined) => {
  if (!me.permissions.includes('org.manage')) {
    return <PageRefused label="Job titles" />;
  }
  const job = await loadMembers((await props?.params)?.id ?? '');
  if (!job.ok) {
    return (
      <>
        <BackTo href="/admin/organisation/job-titles" label="Job titles" />
        <p role="alert">Could not load this job title.</p>
      </>
    );
  }
  return <JobScreen key={job.data.page.id} initial={job.data.page} />;
});
