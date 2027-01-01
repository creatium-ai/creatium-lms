import 'server-only';
import {
  PolicyPeopleQuery,
  PolicyPeopleShown,
  type CompanyPolicy,
  type PolicyPerson,
} from '@open-lms/contracts';
import { fetchPolicyPeople } from '../../../../../_api/company-policies';
import { loadPage, type PageLoad } from '../../../../_list/load-page';
import { readParam, type AddressParams } from '../../../../_list/search-state';
import { isAsked } from '../_copy';
import type { PeopleState } from './address';

export type PeopleView = PageLoad<PeopleState, PolicyPerson>;

/** One page of the people the address asks for. */
function loadPolicyPeople(id: string, params: AddressParams): Promise<PeopleView> {
  const state: PeopleState = {
    show: readParam(PolicyPeopleShown, params.show),
    after: readParam(PolicyPeopleQuery.shape.cursor, params.after),
  };
  return loadPage(state, ({ show, after }) =>
    fetchPolicyPeople(id, { accepted: show ?? undefined, cursor: after ?? undefined }),
  );
}

/**
 * The people to show with a policy. Nobody is missing from one that asks nobody, so then only those
 * who accepted it are shown. When there are none, one no longer used still gives its file: those who
 * accepted it may all have left.
 */
export async function loadPeopleOf(
  policy: CompanyPolicy,
  params: AddressParams,
): Promise<PeopleView | null> {
  if (isAsked(policy)) {
    return loadPolicyPeople(policy.id, params);
  }
  return policy.accepted > 0 || policy.stoppedAt !== null
    ? loadPolicyPeople(policy.id, { ...params, show: 'yes' })
    : null;
}
