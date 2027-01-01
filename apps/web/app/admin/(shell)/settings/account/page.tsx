import { AccountLms } from '../../../../_lms/LmsList';
import { AccountPolicies } from '../../../../_policies/AccountPolicies';
import { loadMyPolicies } from '../../../../_policies/my-policies';
import { loadLmsRows } from '../../../../_lms/rows';
import { readMySignIn } from '../../../../_api/my-sign-in';
import { reasonOf } from '../../../../_api/admin-call';
import { SIGN_IN_PATH } from '../../../../_auth/session';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { problemOf } from '../../../_list/problem';
import { AccountRead } from './AccountRead';
import { addressesOf, OPEN_PASSWORD } from './addresses';

export const generateMetadata = adminTitle('account');

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default adminPage('account', async ({ entry, me }, props: Props | undefined) => {
  const [signIn, mine, policies] = await Promise.all([
    readMySignIn(),
    loadLmsRows(me.manyLms),
    loadMyPolicies(),
  ]);
  // Back from signing in again: the form the person had asked for opens by itself.
  const asked = (await props?.searchParams)?.[OPEN_PASSWORD] === '1';
  return (
    <AccountRead
      entry={entry}
      read={signIn.ok ? signIn.data : problemOf(reasonOf(signIn.failure, 'GET'))}
      addresses={addressesOf(SIGN_IN_PATH, entry.path)}
      openPassword={asked && signIn.ok && signIn.data.fresh}
    >
      {mine ? <AccountLms items={mine} /> : null}
      {policies ? <AccountPolicies items={policies} /> : null}
    </AccountRead>
  );
});
