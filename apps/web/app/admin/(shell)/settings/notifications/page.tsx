import { NotificationParams, NotificationsQuery } from '@open-lms/contracts';
import { findNotification, listNotifications } from '../../../../_api/notifications';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { loadPage } from '../../../_list/load-page';
import { readParam, type AddressParams } from '../../../_list/search-state';
import { Notifications } from './Notifications';

interface Props {
  searchParams: Promise<AddressParams>;
}

/** The one the address asks for, as the search of the admin area does. Gone by now: just the list. */
async function askedFor(id: string | null) {
  const answer = id === null ? null : await findNotification(id);
  return answer?.ok ? answer.data.items[0] : undefined;
}

export const generateMetadata = adminTitle('notifications');

export default adminPage('notifications', async (_context, props: Props | undefined) => {
  const params = await props?.searchParams;
  const after = readParam(NotificationsQuery.shape.cursor, params?.after);
  const [view, opened] = await Promise.all([
    loadPage({ q: null, after }, (state) => listNotifications(state.after ?? undefined)),
    askedFor(readParam(NotificationParams.shape.id, params?.open)),
  ]);
  return <Notifications view={view} opened={opened} />;
});
