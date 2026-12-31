import 'server-only';
import { fetchCatalogSetting } from '../../../../_api/course-catalog';
import { changeCatalogSetting, readCatalogSetting } from './actions';
import { CatalogSetting } from './CatalogSetting';

export async function loadCatalogCard(courseId: string) {
  const result = await fetchCatalogSetting(courseId);
  return result.ok ? (
    <CatalogSetting
      key={`catalog-${courseId}`}
      courseId={courseId}
      initial={result.data.enabled}
      save={changeCatalogSetting}
      read={readCatalogSetting}
    />
  ) : null;
}
