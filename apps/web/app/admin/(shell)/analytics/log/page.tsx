import { adminPage, adminTitle } from '../../../_guard/admin-page';
import type { AddressParams } from '../../../_list/search-state';
import { LogScreen } from './_screen/LogScreen';
import { parseLogState } from './_state/address';
import { loadLog } from './_state/load';

interface PageProps {
  searchParams?: Promise<AddressParams>;
}

export const generateMetadata = adminTitle('analytics');

export default adminPage('analytics', async ({ me }, props: PageProps | undefined) => {
  const params = (await props?.searchParams) ?? {};
  return <LogScreen view={await loadLog(parseLogState(params), me.permissions)} />;
});
