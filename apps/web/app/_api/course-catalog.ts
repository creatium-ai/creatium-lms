import 'server-only';
import {
  CatalogJoined,
  CatalogTakenBack,
  CourseCatalog,
  CatalogSettings,
  type CatalogEdit,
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

/** Takes back a request for the course, or leaves its waitlist. */
export function takeBackRequest(id: string) {
  return callApi({
    method: 'DELETE',
    path: `${catalog}/${encodeURIComponent(id)}`,
    shape: CatalogTakenBack,
  });
}
