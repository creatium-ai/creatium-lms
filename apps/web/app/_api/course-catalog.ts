import 'server-only';
import { CatalogSettings, type CatalogEdit } from '@open-lms/contracts';
import { callAdminApi } from './admin-call';

const pathOf = (id: string) => `/courses/${encodeURIComponent(id)}/catalog`;
export function fetchCatalogSetting(courseId: string) {
  return callAdminApi({ path: pathOf(courseId), shape: CatalogSettings });
}
export function saveCatalogSetting(courseId: string, body: CatalogEdit) {
  return callAdminApi({ path: pathOf(courseId), method: 'PUT', body, shape: CatalogSettings });
}
