import 'server-only';
import type { MyLmsList } from '@open-lms/contracts';
import type { ReactNode } from 'react';
import { LEARNER_HOME } from '../../(learner)/_ui/routes';
import { loadBrand, type BrandView } from '../../_api/brand';
import { loadMe, type Me } from '../../_api/me';
import { readMyLms } from '../../_api/my-lms';
import { LmsTab } from '../../_lms/LmsTab';
import type { EntryBrand } from '../../admin/_entry/BrandName';
import { entryBrand, signInPage } from '../../admin/_entry/state-screen';
import { offersAdminArea } from '../../admin/_guard/two-step';
import { ADMIN_HOME } from '../../admin/_menu/menu';
import { SIGN_IN_PATH, SIGN_OUT_PATH } from '../../_auth/session';
import { StateScreen } from '../../admin/_ui/StateCard';
import { decideLearner } from '../../(learner)/_guard/decide';

interface Ready {
  me: Me;
  mine: MyLmsList;
  look: BrandView['look'];
  /** The site's own mark: the page is about the account, not about the LMS that is open. */
  brand: EntryBrand;
  back: string;
}

/**
 * Draws a page about the account for whoever is signed in, whatever their roles, or says why it
 * cannot be shown.
 */
export async function accountPage(draw: (ready: Ready) => ReactNode): Promise<ReactNode> {
  const decision = decideLearner(await loadMe());
  if (decision.kind === 'state') {
    const { state } = decision;
    return state.kind === 'signed_out' ? (
      signInPage(true)
    ) : (
      <StateScreen state={state} signInPath={SIGN_IN_PATH} signOutPath={SIGN_OUT_PATH} />
    );
  }
  const { me } = decision;
  const [mine, { look }] = await Promise.all([readMyLms(), loadBrand()]);
  if (!mine.ok) {
    const { requestId } = mine.failure;
    const state = { kind: 'error', requestId } as const;
    return <StateScreen state={state} signInPath={SIGN_IN_PATH} signOutPath={SIGN_OUT_PATH} />;
  }
  const back = offersAdminArea(me) ? ADMIN_HOME : LEARNER_HOME;
  return (
    <>
      <LmsTab id={me.organisationId} />
      {draw({ me, mine: mine.data, look, back, brand: entryBrand() })}
    </>
  );
}
