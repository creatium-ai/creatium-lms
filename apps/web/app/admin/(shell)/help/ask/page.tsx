import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { AskScreen } from '../_screen/AskScreen';
import { HelpScreen } from '../_screen/HelpScreen';
import { helpPage } from '../_screen/load';

export const generateMetadata = adminTitle('help', { name: 'Ask a question' });

export default adminPage('help', ({ me }) =>
  helpPage((view) =>
    view.writeTo === undefined ? (
      <AskScreen replyTo={me.email} requests={view.requests} />
    ) : (
      <HelpScreen view={view} />
    ),
  ),
);
