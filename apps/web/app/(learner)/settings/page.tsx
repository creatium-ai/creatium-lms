import { readCalendarLink } from '../../_api/calendar-link';
import { loadLmsRows } from '../../_lms/rows';
import { learnerFailure, learnerPage, learnerTitle } from '../_guard/learner-page';
import { loadConnectors } from '../_learning/load';
import { currentTheme } from '../_themes/current';
import { SETTINGS_TITLE } from '../_ui/routes';

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export const generateMetadata = learnerTitle<Props>(SETTINGS_TITLE);

export default learnerPage<Props>(async ({ me }, { searchParams }) => {
  const [own, calendar, lms] = await Promise.all([
    loadConnectors(),
    readCalendarLink(),
    loadLmsRows(me.manyLms),
  ]);
  if (!own.ok) {
    return learnerFailure(own.failure);
  }
  if (!calendar.ok) {
    return learnerFailure(calendar.failure);
  }
  const { Settings } = await currentTheme();
  const { connected: provider } = await searchParams;
  // Anyone can write the address, so it is believed only when the account really is connected.
  const fresh = own.data.find(({ id, connected }) => connected && id === provider);
  return (
    <Settings
      connectors={own.data}
      justConnected={fresh?.name}
      lms={lms}
      calendar={calendar.data}
    />
  );
});
