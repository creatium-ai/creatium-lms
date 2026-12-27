import { redirect } from 'next/navigation';
import { desktopPage } from '../../../../../_desktop/Page';
import { openAddress } from '../../../../../_lms/address';
import { adminPage, adminTitle } from '../../../../_guard/admin-page';

export const generateMetadata = adminTitle('general', { name: async () => 'Desktop app' });

interface Props {
  searchParams: Promise<{ address?: string }>;
}
export default adminPage<Props>('general', async (_, props) => {
  const address = (await props?.searchParams)?.address;
  if (
    typeof address === 'string' &&
    /^[a-z0-9-]{3,40}$/.test(address) &&
    address !== (await openAddress())
  ) {
    redirect('/account/lms/open?' + new URLSearchParams({ address, desktop: 'admin' }));
  }
  return desktopPage(true);
});
