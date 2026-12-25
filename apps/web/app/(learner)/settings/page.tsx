import { readMcpConnection } from '../../_api/mcp-connection';
import { loadLmsRows } from '../../_lms/rows';
import { learnerFailure, learnerPage, learnerTitle } from '../_guard/learner-page';
import { usesSample } from '../_home/uses-sample';
import { loadConnectors } from '../_learning/load';
import { currentTheme } from '../_themes/current';
import { SETTINGS_TITLE } from '../_ui/routes';

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export const generateMetadata = learnerTitle<Props>(SETTINGS_TITLE);

export default learnerPage<Props>(async ({ me }, { searchParams }) => {
  const [own, lms, policy] = await Promise.all([
    loadConnectors(),
    loadLmsRows(me.manyLms),
    usesSample() ? undefined : readMcpConnection(),
  ]);
  if (!own.ok) {
    return learnerFailure(own.failure);
  }
  const { Settings } = await currentTheme();
  const { connected: provider } = await searchParams;
  // Anyone can write the address, so it is believed only when the account really is connected.
  const fresh = own.data.find(({ id, connected }) => connected && id === provider);
  const connection = policy?.ok && policy.data.enabled ? policy.data : undefined;
  return (
    <Settings connectors={own.data} justConnected={fresh?.name} lms={lms} connection={connection} />
  );
});
