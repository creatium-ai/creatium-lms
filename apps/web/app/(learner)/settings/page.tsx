import { desktopVisible } from '../../_desktop/access';
import { readMySignIn } from '../../_api/my-sign-in';
import { offersGoogle } from '../../_auth/google';
import { loadMyPolicies } from '../../_policies/my-policies';
import { loadLmsRows } from '../../_lms/rows';
import { learnerFailure, learnerPage, learnerTitle } from '../_guard/learner-page';
import {
  loadCalendarLink,
  loadCoachMemory,
  loadConnectors,
  loadNoticeChoices,
} from '../_learning/load';
import { currentTheme } from '../_themes/current';
import { SETTINGS_TITLE } from '../_ui/routes';

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export const generateMetadata = learnerTitle<Props>(SETTINGS_TITLE);

/** Asked only where Google is set up. The page stands without the answer. */
async function googleLinkedSince(): Promise<string | undefined> {
  if (!(await offersGoogle())) {
    return undefined;
  }
  const signIn = await readMySignIn();
  return signIn.ok ? signIn.data.google?.since : undefined;
}

export default learnerPage<Props>(async ({ me }, { searchParams }) => {
  const [own, calendar, coachMemory, lms, google, policies, notices] = await Promise.all([
    loadConnectors(),
    loadCalendarLink(),
    loadCoachMemory(),
    loadLmsRows(me.manyLms),
    googleLinkedSince(),
    loadMyPolicies(),
    loadNoticeChoices(),
  ]);
  if (!own.ok) {
    return learnerFailure(own.failure);
  }
  const { Settings } = await currentTheme();
  const { connected: provider } = await searchParams;
  // Anyone can write the address, so it is believed only when the account really is connected.
  const fresh = own.data.find(({ id, connected }) => connected && id === provider);
  return (
    <Settings
      desktopApp={await desktopVisible()}
      connectors={own.data}
      justConnected={fresh?.name}
      google={google}
      lms={lms}
      policies={policies}
      notices={notices}
      calendar={calendar.ok ? calendar.data : 'failed'}
      coachMemory={coachMemory}
    />
  );
});
