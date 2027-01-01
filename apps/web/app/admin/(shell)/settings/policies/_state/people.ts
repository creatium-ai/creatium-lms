import 'server-only';
import { PolicyPeopleQuery, PolicyPeopleShown, type PolicyPerson } from '@open-lms/contracts';
import { fetchPolicyPeople } from '../../../../../_api/company-policies';
import { loadPage, type PageLoad } from '../../../../_list/load-page';
import { readParam, type AddressParams } from '../../../../_list/search-state';
import type { PeopleState } from './address';

export type PeopleView = PageLoad<PeopleState, PolicyPerson>;

/** One page of the people the address asks for. */
export function loadPolicyPeople(id: string, params: AddressParams): Promise<PeopleView> {
  const state: PeopleState = {
    show: readParam(PolicyPeopleShown, params.show),
    after: readParam(PolicyPeopleQuery.shape.cursor, params.after),
  };
  return loadPage(state, ({ show, after }) =>
    fetchPolicyPeople(id, { accepted: show ?? undefined, cursor: after ?? undefined }),
  );
}
