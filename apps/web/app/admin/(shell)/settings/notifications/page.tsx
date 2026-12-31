import { NotificationsQuery } from '@open-lms/contracts';
import { listNotifications } from '../../../../_api/notifications';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { loadPage } from '../../../_list/load-page';
import { readParam, type AddressParams } from '../../../_list/search-state';
import { Notifications } from './Notifications';

interface Props {
  searchParams: Promise<AddressParams>;
}

export const generateMetadata = adminTitle('notifications');

export default adminPage('notifications', async (_context, props: Props | undefined) => {
  const params = await props?.searchParams;
  const after = readParam(NotificationsQuery.shape.cursor, params?.after);
  const view = await loadPage({ q: null, after }, (state) =>
    listNotifications(state.after ?? undefined),
  );
  return <Notifications view={view} />;
});
