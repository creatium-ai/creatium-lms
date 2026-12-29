import { desktopVisible } from '../../../_desktop/access';
import { desktopPage } from '../../../_desktop/Page';
import { learnerPage, learnerTitle } from '../../_guard/learner-page';

export const generateMetadata = learnerTitle(async () =>
  (await desktopVisible()) ? 'Desktop app' : 'Page not found',
);

export default learnerPage(({ me }) => desktopPage(false, me.organisationId));
