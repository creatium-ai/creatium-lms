import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { SignInScreen } from './_screen/SignInScreen';
import { loadJoining } from './_state/joining';
import { loadSignIn } from './_state/load';

export const generateMetadata = adminTitle('sign-in');

export default adminPage('sign-in', async ({ me }) => (
  <SignInScreen
    view={await loadSignIn(me.permissions)}
    joining={await loadJoining(me.permissions)}
  />
));
