import 'server-only';
import {
  CatalogJoined,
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

export function fetchCatalog() {
  return callApi({ method: 'GET', path: catalog, shape: CourseCatalog });
}

export function enrollInCourse(id: string) {
  return callApi({
    method: 'PUT',
    path: `${catalog}/${encodeURIComponent(id)}`,
    shape: CatalogJoined,
  });
}

/** The code goes in the body: an address is written to logs. */
export function joinCourseByCode(body: JoinByCode) {
  return callApi({ method: 'POST', path: `${catalog}/code`, body, shape: JoinedByCode });
}
