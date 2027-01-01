import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { WebhooksScreen } from './_screen/WebhooksScreen';
import { loadWebhooks } from './_state/load';

export const generateMetadata = adminTitle('webhooks');

export default adminPage('webhooks', async ({ entry }) => (
  <WebhooksScreen entry={entry} view={await loadWebhooks()} />
));
