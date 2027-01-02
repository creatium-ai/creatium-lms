import type { Me } from '../../_api/me';
import { loadMyLanguage } from '../../_api/my-language';
import { readMySignIn } from '../../_api/my-sign-in';
import { offersGoogle } from '../../_auth/google';
import { loadMyBadges } from '../../_badges/my-badges';
import { hasLanguages, offeredLanguages } from '../../_language/page-language';
import { loadLmsRows } from '../../_lms/rows';
import { loadMyPolicies } from '../../_policies/my-policies';
import { loadMyPriorLearning } from '../../_prior-learning/mine';
import { loadCalendarLink, loadCoachMemory, loadNoticeChoices } from '../_learning/load';
import type { LanguageSetting } from '../_themes/types';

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

/** What each card of the settings shows, all asked for at once. */
export async function loadCards(me: Me) {
  const [calendar, ...rest] = await Promise.all([
    loadCalendarLink(),
    loadCoachMemory(),
    loadLmsRows(me.manyLms),
    googleLinkedSince(),
    loadMyBadges(),
    loadMyPolicies(),
    loadMyPriorLearning(),
    loadNoticeChoices(),
    languageSetting(),
  ]);
  const [coachMemory, lms, google, badges, policies, priorLearning, notices, language] = rest;
  const mine = { badges, policies, priorLearning, notices, language };
  return {
    calendar: calendar.ok ? calendar.data : ('failed' as const),
    coachMemory,
    lms,
    google,
    ...mine,
  };
}
