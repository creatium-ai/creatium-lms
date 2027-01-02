import 'server-only';
import type { AtRiskLearner, AtRiskList } from '@open-lms/contracts';
import { fetchAtRisk } from '../../../../_api/progress';
import { loadPage, type PageLoad } from '../../../_list/load-page';
import type { TeamPick } from '../_screen/load';
import { atRiskApiQuery, type AtRiskState } from './address';

export interface AtRiskView {
  list: PageLoad<AtRiskState, AtRiskLearner>;
  /** The team chosen, by name. */
  team: TeamPick | null;
  /** The address named a team this person cannot see, or that is gone, so everyone is shown. */
  teamGone: boolean;
}

/** One page of who may not finish in time, or why it could not be read. */
export async function loadAtRisk(state: AtRiskState): Promise<AtRiskView> {
  let unit: AtRiskList['unit'] = null;
  let missing = false;
  const list = await loadPage(state, async (asked) => {
    const answer = await fetchAtRisk(atRiskApiQuery(asked));
    unit = answer.ok ? answer.data.unit : null;
    missing = !answer.ok && answer.kind === 'not_found';
    return answer;
  });
  if (missing && state.team !== null) {
    return { ...(await loadAtRisk({ team: null, after: null })), teamGone: true };
  }
  return { list, team: unit, teamGone: false };
}
