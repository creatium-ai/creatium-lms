import 'server-only';
import {
  CatalogJoined,
  CatalogTakenBack,
  CourseCatalog,
  CatalogSettings,
  JoinedByCode,
  type CatalogEdit,
  type JoinByCode,
  type JoinCodeRenewal,
} from '@open-lms/contracts';
import { callAdminApi } from './admin-call';
import { callApi } from './call';

const pathOf = (id: string) => `/courses/${encodeURIComponent(id)}/catalog`;
export function fetchCatalogSetting(courseId: string) {
  return callAdminApi({ path: pathOf(courseId), shape: CatalogSettings });
}
export function saveCatalogSetting(courseId: string, body: CatalogEdit) {
  return callAdminApi({ path: pathOf(courseId), method: 'PUT', body, shape: CatalogSettings });
}

export function renewJoinCode(courseId: string, body: JoinCodeRenewal) {
  const path = `${pathOf(courseId)}/code`;
  return callAdminApi({ path, method: 'POST', body, shape: CatalogSettings });
}

const catalog = '/me/catalog';

/** A page of the courses the signed-in person can join. `codes`: also those that ask for a code. */
export function fetchCatalog(cursor?: string, codes = true) {
  const query = { cursor, codes: codes ? 'true' : undefined };
  return callApi({ method: 'GET', path: catalog, query, shape: CourseCatalog });
}

/** One course, as it is offered to the signed-in person. In `items` only when it is listed. */
export function fetchOffer(courseId: string) {
  const query = { courseId, codes: 'true' };
  return callApi({ method: 'GET', path: catalog, query, shape: CourseCatalog });
}

export function enrollInCourse(id: string) {
  return callApi({
    method: 'PUT',
    path: `${catalog}/${encodeURIComponent(id)}`,
    shape: CatalogJoined,
  });
}

/** Takes back a request for the course, or leaves its waitlist. */
export function takeBackRequest(id: string) {
  return callApi({
    method: 'DELETE',
    path: `${catalog}/${encodeURIComponent(id)}`,
    shape: CatalogTakenBack,
  });
}

/** The code goes in the body: an address is written to logs. */
export function joinCourseByCode(body: JoinByCode) {
  return callApi({ method: 'POST', path: `${catalog}/code`, body, shape: JoinedByCode });
}
