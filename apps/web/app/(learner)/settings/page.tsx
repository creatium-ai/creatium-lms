import { desktopVisible } from '../../_desktop/access';
import { readMySignIn } from '../../_api/my-sign-in';
import { offersGoogle } from '../../_auth/google';
import { loadMyBadges } from '../../_badges/my-badges';
import { loadMyLanguage } from '../../_api/my-language';
import { hasLanguages, offeredLanguages } from '../../_language/page-language';
import { loadMyPolicies } from '../../_policies/my-policies';
import { loadMyPriorLearning } from '../../_prior-learning/mine';
import { loadLmsRows } from '../../_lms/rows';
import { learnerFailure, learnerPage, learnerTitle } from '../_guard/learner-page';
import { loadCalendarLink, loadConnectors, loadNoticeChoices } from '../_learning/load';
import { currentTheme } from '../_themes/current';
import type { LanguageSetting } from '../_themes/types';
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

/** Asked only where there is more than one. Without an answer the card is left out. */
async function languageSetting(): Promise<LanguageSetting | undefined> {
  const mine = hasLanguages() ? await loadMyLanguage() : null;
  return mine?.ok ? { ...mine.data, offered: offeredLanguages() } : undefined;
}

export default learnerPage<Props>(async ({ me }, { searchParams }) => {
  const [own, calendar, lms, google, badges, policies, priorLearning, notices, language] =
    await Promise.all([
      loadConnectors(),
      loadCalendarLink(),
      loadLmsRows(me.manyLms),
      googleLinkedSince(),
      loadMyBadges(),
      loadMyPolicies(),
      loadMyPriorLearning(),
      loadNoticeChoices(),
      languageSetting(),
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
      badges={badges}
      policies={policies}
      priorLearning={priorLearning}
      notices={notices}
      language={language}
      calendar={calendar.ok ? calendar.data : 'failed'}
    />
  );
});
