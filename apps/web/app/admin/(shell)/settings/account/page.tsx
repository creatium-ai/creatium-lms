import { AccountLms } from '../../../../_lms/LmsList';
import { loadLmsRows } from '../../../../_lms/rows';
import { readMySignIn } from '../../../../_api/my-sign-in';
import { reasonOf } from '../../../../_api/admin-call';
import { SIGN_IN_PATH } from '../../../../_auth/session';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { problemOf } from '../../../_list/problem';
import { AccountProblem, AccountScreen } from './AccountScreen';
import { addressesOf, OPEN_PASSWORD } from './addresses';

export const generateMetadata = adminTitle('account');

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default adminPage('account', async ({ entry, me }, props: Props | undefined) => {
  const [signIn, mine] = await Promise.all([readMySignIn(), loadLmsRows(me.manyLms)]);
  if (!signIn.ok) {
    const problem = problemOf(reasonOf(signIn.failure, 'GET'));
    return <AccountProblem entry={entry} problem={problem} />;
  }
  // Back from signing in again: the form the person had asked for opens by itself.
  const asked = (await props?.searchParams)?.[OPEN_PASSWORD] === '1';
  return (
    <AccountScreen
      entry={entry}
      initial={signIn.data}
      addresses={addressesOf(SIGN_IN_PATH, entry.path)}
      openPassword={asked && signIn.data.fresh}
    >
      {mine ? <AccountLms items={mine} /> : null}
    </AccountScreen>
  );
});
