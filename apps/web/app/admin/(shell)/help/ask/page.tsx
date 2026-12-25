import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { subjectFor } from '../_screen/about';
import { AskScreen } from '../_screen/AskScreen';
import { HelpScreen } from '../_screen/HelpScreen';
import { helpPage } from '../_screen/load';

interface PageProps {
  searchParams?: Promise<{ about?: string | string[] }>;
}

export const generateMetadata = adminTitle('help', { name: 'Ask a question' });

export default adminPage('help', async ({ me }, props: PageProps | undefined) => {
  const subject = subjectFor((await props?.searchParams)?.about);
  return helpPage((view) =>
    view.writeTo === undefined ? (
      <AskScreen replyTo={me.email} requests={view.requests} subject={subject} />
    ) : (
      <HelpScreen view={view} />
    ),
  );
});
