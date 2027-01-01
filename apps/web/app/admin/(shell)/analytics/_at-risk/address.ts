import { AtRiskQuery } from '@open-lms/contracts';
import { readParam, type AddressParams } from '../../../_list/search-state';
import { ANALYTICS_PATH } from '../_screen/address';

const PAGE_SIZE = 25;
const { unit, cursor } = AtRiskQuery.shape;

/** One team or everyone the reader may see, and the page. It lives in the address. */
export interface AtRiskState {
  team: string | null;
  after: string | null;
}

export const parseAtRisk = (params: AddressParams): AtRiskState => ({
  team: readParam(unit, params.team),
  after: readParam(cursor, params.after),
});

function queryOf(all: Record<string, string | null>): string {
  const given = Object.entries(all).filter((one): one is [string, string] => one[1] !== null);
  return new URLSearchParams(given).toString();
}

export function atRiskHref({ team, after }: AtRiskState): string {
  const query = queryOf({ team, after });
  return `${ANALYTICS_PATH}/at-risk${query === '' ? '' : `?${query}`}`;
}

/** The query the API is asked with. It names a team by the id of its unit. */
export const atRiskApiQuery = ({ team, after }: AtRiskState): string =>
  queryOf({ unit: team, cursor: after, limit: String(PAGE_SIZE) });
