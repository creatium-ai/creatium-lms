import 'server-only';
import { BadgePeopleQuery, type BadgePerson } from '@open-lms/contracts';
import { fetchBadgePeople } from '../../../../../_api/badges';
import { loadPage, type PageLoad } from '../../../../_list/load-page';
import { readParam, type AddressParams } from '../../../../_list/search-state';
import type { PeopleState } from './address';

export type PeopleView = PageLoad<PeopleState, BadgePerson>;

/** One page of the people who have a badge. */
export function loadBadgePeople(id: string, params: AddressParams): Promise<PeopleView> {
  const state: PeopleState = { after: readParam(BadgePeopleQuery.shape.cursor, params.after) };
  return loadPage(state, ({ after }) => fetchBadgePeople(id, { cursor: after ?? undefined }));
}
