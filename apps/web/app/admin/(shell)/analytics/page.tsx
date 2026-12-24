import { adminPage, adminTitle } from '../../_guard/admin-page';
import type { AddressParams } from '../../_list/search-state';
import { analyticsSearchRefused, parseAnalyticsState } from './_screen/address';
import { AnalyticsScreen } from './_screen/AnalyticsScreen';
import { loadAnalytics } from './_screen/load';

interface PageProps {
  searchParams?: Promise<AddressParams>;
}

export const generateMetadata = adminTitle('analytics');

export default adminPage('analytics', async ({ me }, props: PageProps | undefined) => {
  const params = (await props?.searchParams) ?? {};
  const view = await loadAnalytics(parseAnalyticsState(params));
  return (
    <AnalyticsScreen
      view={view}
      everyone={me.permissions.includes('progress.read')}
      refusedSearch={analyticsSearchRefused(params)}
      exportFailed={params.export === 'failed'}
    />
  );
});
