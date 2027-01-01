import 'server-only';
import { fetchCatalogSetting } from '../../../../_api/course-catalog';
import { changeCatalogSetting, makeNewCode, readCatalogSetting } from './actions';
import { CatalogSetting } from './CatalogSetting';

export async function loadCatalogCard(courseId: string, published: boolean) {
  const result = await fetchCatalogSetting(courseId).catch(() => null);
  if (result?.ok === false && (result.kind === 'forbidden' || result.kind === 'not_found')) {
    return null;
  }
  return (
    <CatalogSetting
      key={`catalog-${courseId}`}
      courseId={courseId}
      published={published}
      initial={result?.ok ? result.data : null}
      save={changeCatalogSetting}
      read={readCatalogSetting}
      renew={makeNewCode}
    />
  );
}
