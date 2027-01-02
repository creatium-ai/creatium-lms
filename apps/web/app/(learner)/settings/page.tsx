import { desktopVisible } from '../../_desktop/access';
import { learnerFailure, learnerPage, learnerTitle } from '../_guard/learner-page';
import { loadConnectors } from '../_learning/load';
import { currentTheme } from '../_themes/current';
import { SETTINGS_TITLE } from '../_ui/routes';
import { loadCards } from './load-cards';

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export const generateMetadata = learnerTitle<Props>(SETTINGS_TITLE);

export default learnerPage<Props>(async ({ me }, { searchParams }) => {
  const [own, cards] = await Promise.all([loadConnectors(), loadCards(me)]);
  if (!own.ok) {
    return learnerFailure(own.failure);
  }
  const { Settings } = await currentTheme();
  const { connected: provider } = await searchParams;
  // Anyone can write the address, so it is believed only when the account really is connected.
  const fresh = own.data.find(({ id, connected }) => connected && id === provider);
  return (
    <Settings
      desktopApp={await desktopVisible()}
      connectors={own.data}
      justConnected={fresh?.name}
      {...cards}
    />
  );
});
