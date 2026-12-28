import 'server-only';
import { fetchCatalogSetting } from '../../../../_api/course-catalog';
import { changeCatalogSetting } from './actions';
import { CatalogSetting } from './CatalogSetting';

export async function loadCatalogCard(courseId: string) {
  const result = await fetchCatalogSetting(courseId);
  return result.ok ? (
    <CatalogSetting
      key={courseId}
      courseId={courseId}
      initial={result.data.enabled}
      save={changeCatalogSetting}
    />
  ) : null;
}
