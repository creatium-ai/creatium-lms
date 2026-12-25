import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { mailSettingsFor, mayOpenEmail } from '../../../_guard/mail';
import { PageRefused } from '../../../_ui/pages';
import { EmailScreen } from './_screen/EmailScreen';

export const generateMetadata = adminTitle('email', { name: 'Email', mayOpen: mayOpenEmail });

export default adminPage('email', async ({ entry, me }) => {
  const result = await mailSettingsFor(me);
  if (!result.ok && ['forbidden', 'signed_out', 'account', 'not_found'].includes(result.kind)) {
    return <PageRefused label={entry.label} />;
  }
  return <EmailScreen settings={result.ok ? result.data : null} />;
});
