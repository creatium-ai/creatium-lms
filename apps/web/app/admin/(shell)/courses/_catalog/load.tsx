import 'server-only';
import { fetchCatalogSetting } from '../../../../_api/course-catalog';
import { RetryButton } from '../../../_ui/StateActions';
import { CardTitle, Head, PanelCard } from '../_course/panel-styles';
import { changeCatalogSetting, makeNewCode, readCatalogSetting } from './actions';
import { CatalogSetting } from './CatalogSetting';

export async function loadCatalogCard(courseId: string) {
  const result = await fetchCatalogSetting(courseId).catch(() => null);
  if (!result?.ok) {
    if (result?.kind === 'forbidden' || result?.kind === 'not_found') {
      return null;
    }
    return (
      <PanelCard>
        <Head>
          <CardTitle>Enrollment</CardTitle>
        </Head>
        <p role="alert">We could not load the enrollment setting.</p>
        <RetryButton statusAlign="start" />
      </PanelCard>
    );
  }
  return (
    <CatalogSetting
      key={`catalog-${courseId}`}
      courseId={courseId}
      initial={result.data}
      save={changeCatalogSetting}
      read={readCatalogSetting}
      renew={makeNewCode}
    />
  );
}
