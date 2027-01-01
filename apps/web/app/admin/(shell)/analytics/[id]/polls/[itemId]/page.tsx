import { ItemParams } from '@open-lms/contracts';
import { fetchPollReport } from '../../../../../../_api/poll-report';
import { adminPage, adminTitle } from '../../../../../_guard/admin-page';
import { problemOf } from '../../../../../_list/problem';
import { PollScreen, type PollView } from '../../../../courses/_poll/PollScreen';
import { loadReportTitle } from '../../../../courses/_report/load';

interface PageProps {
  params?: Promise<{ id?: string; itemId?: string }>;
  searchParams?: Promise<{ course?: string | string[] }>;
}

async function load(poll: ItemParams, hint: unknown): Promise<PollView> {
  const [found, course] = await Promise.all([
    fetchPollReport(poll),
    loadReportTitle(poll.courseId, hint),
  ]);
  if (found.ok) {
    return { kind: 'poll', ...poll, course, report: found.data };
  }
  return found.kind === 'not_found'
    ? { kind: 'missing' }
    : { kind: 'problem', problem: problemOf(found) };
}

export const generateMetadata = adminTitle('analytics', { name: 'Poll results' });

export default adminPage('analytics', async (_context, props: PageProps | undefined) => {
  const [params, query] = await Promise.all([props?.params, props?.searchParams]);
  const poll = ItemParams.safeParse({ courseId: params?.id, itemId: params?.itemId });
  return (
    <PollScreen view={poll.success ? await load(poll.data, query?.course) : { kind: 'missing' }} />
  );
});
