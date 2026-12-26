import { fetchCourseEmails } from '../../../../_api/course-emails';
import { fetchReminders } from '../../../../_api/reminders';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { mailSettingsFor } from '../../../_guard/mail';
import { PageRefused } from '../../../_ui/pages';
import { EmailScreen } from './_screen/EmailScreen';

export const generateMetadata = adminTitle('email');

type Mail = Awaited<ReturnType<typeof mailSettingsFor>>;

/** An install where companies sign up themselves has one mail server, which no company changes. */
function settingsOf(mail: Mail) {
  if (mail.ok) {
    return mail.data;
  }
  return mail.kind === 'forbidden' || mail.kind === 'not_found' ? 'elsewhere' : null;
}

export default adminPage('email', async ({ entry, me }) => {
  const [mail, courseEmails, reminders] = await Promise.all([
    mailSettingsFor(me),
    fetchCourseEmails(),
    fetchReminders(),
  ]);
  if (!mail.ok && (mail.kind === 'signed_out' || mail.kind === 'account')) {
    return <PageRefused label={entry.label} />;
  }
  return (
    <EmailScreen
      settings={settingsOf(mail)}
      courseEmails={courseEmails.ok ? courseEmails.data : null}
      reminders={reminders.ok ? reminders.data : null}
    />
  );
});
