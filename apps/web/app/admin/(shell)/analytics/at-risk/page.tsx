import { adminPage, adminTitle } from '../../../_guard/admin-page';
import type { AddressParams } from '../../../_list/search-state';
import { parseAtRisk } from '../_at-risk/address';
import { AtRiskScreen } from '../_at-risk/AtRiskScreen';
import { AT_RISK_COPY } from '../_at-risk/copy';
import { loadAtRisk } from '../_at-risk/load';

interface PageProps {
  searchParams?: Promise<AddressParams>;
}

const TITLE = AT_RISK_COPY.title;

export const generateMetadata = adminTitle('analytics', { name: TITLE });

export default adminPage('analytics', async ({ me }, props: PageProps | undefined) => {
  const params = (await props?.searchParams) ?? {};
  return (
    <AtRiskScreen
      view={await loadAtRisk(parseAtRisk(params))}
      everyone={me.permissions.includes('progress.read')}
    />
  );
});
