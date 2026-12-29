import { release } from '../../../_desktop/release';
import { notFound, redirect } from 'next/navigation';
import { desktopVisible } from '../../../_desktop/access';
import { desktopPage } from '../../../_desktop/Page';
import { openAddress } from '../../../_lms/address';
import { learnerPage, learnerTitle } from '../../_guard/learner-page';

export const generateMetadata = learnerTitle(async () =>
  (await desktopVisible()) ? 'Desktop app' : 'Page not found',
);

interface Props {
  searchParams: Promise<{ address?: string }>;
}
export default learnerPage<Props>(async ({ me }, { searchParams }) => {
  if (!release()) {
    return notFound();
  }
  const { address } = await searchParams;
  if (
    typeof address === 'string' &&
    /^[a-z0-9-]{3,40}$/.test(address) &&
    address !== (await openAddress())
  ) {
    redirect('/account/lms/open?' + new URLSearchParams({ address, desktop: '1' }));
  }
  return desktopPage(false, me.organisationId);
});
