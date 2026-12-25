import { adminPage, adminTitle } from '../../../../_guard/admin-page';
import { courseName } from '../../_course/title';
import { FeedbackScreen } from '../../_feedback/FeedbackScreen';
import { loadFeedbackPage } from '../../_feedback/load';

interface PageProps {
  params?: Promise<{ id?: string }>;
}

export const generateMetadata = adminTitle('courses', { name: courseName });

export default adminPage('courses', async (_context, props: PageProps | undefined) => {
  const params = await props?.params;
  return <FeedbackScreen view={await loadFeedbackPage(params?.id)} />;
});
