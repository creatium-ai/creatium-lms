import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { PageNotFound } from '../../../_ui/pages';
import { helpPage } from '../_screen/load';
import { HelpScreen } from '../_screen/HelpScreen';
import { PaidScreen } from '../_screen/PaidScreen';

export const generateMetadata = adminTitle('help', { name: 'Paid support' });

export default adminPage('help', () =>
  helpPage((view) => {
    if (view.writeTo !== undefined) {
      return <HelpScreen view={view} />;
    }
    return view.paid ? <PaidScreen paid={view.paid} /> : <PageNotFound />;
  }),
);
