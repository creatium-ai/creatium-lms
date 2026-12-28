import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { loadBrand } from '../../_api/brand';
import { loadMe } from '../../_api/me';
import { SIGN_IN_PATH, SIGN_OUT_PATH } from '../../_auth/session';
import { entryBrand, stateScreen } from '../_entry/state-screen';
import { OrganizationIcon } from '../../_brand/TabIcon';
import { companyFrame } from '../../_brand/company-frame';
import { LmsGone } from '../../_lms/LmsGone';
import { LmsTab } from '../../_lms/LmsTab';
import { lostOpenLms } from '../../_lms/open-lms';
import { connectWay } from '../_guard/connect-way';
import { decideShell } from '../_guard/decide';
import { openSetupFirst } from '../_guard/open-setup';
import { readPreferences } from '../_guard/preferences';
import { shellData } from '../_guard/shell-data';
import { decideTwoStep, twoStepSignInPath } from '../_guard/two-step';
import { AdminTheme } from '../_look/AdminTheme';
import { AdminShell } from '../_ui/AdminShell';
import { ADMIN_TITLE } from '../_ui/brand';
import { TwoStepNotice } from '../_ui/TwoStepNotice';

export const metadata = { title: ADMIN_TITLE };
// The shell keeps clear of a notch itself. The keyboard must not resize the page: on a tablet
// that would make the screen "short" and swap the rail for the phone bar while someone types.
export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover' as const,
};

function shellSettings(organisationId: string) {
  return Promise.all([readPreferences(), loadBrand(), lostOpenLms(organisationId)]);
}

/** The admin shell, or the reason it cannot be shown. Each page checks again for itself. */
export default async function AdminShellLayout({ children }: { children: ReactNode }) {
  const result = await loadMe();
  const twoStep = decideTwoStep(result);
  if (twoStep === 'sign_in_again') {
    redirect(twoStepSignInPath(SIGN_IN_PATH));
  }
  const decision = decideShell(result);
  if (decision.kind === 'state') {
    return stateScreen(decision.state);
  }
  const { me } = decision;
  await openSetupFirst(me);
  // Not waited for: the shell opens without the way to connect an assistant, which follows.
  const connect = connectWay(me);
  const [preferences, brand, lost] = await shellSettings(me.organisationId);
  const { name, look, logo, background } = brand;
  const data = shellData(me, { ...preferences, signOutPath: SIGN_OUT_PATH });
  return companyFrame(
    me.organisationId,
    <AdminTheme look={look}>
      <LmsTab id={me.organisationId} />
      {lost ? <LmsGone name={name} /> : null}
      <OrganizationIcon logo={logo} />
      <AdminShell
        data={data}
        logo={logo}
        brand={entryBrand()}
        look={look}
        background={background}
        connect={connect}
      >
        {twoStep === 'notice' ? (
          <TwoStepNotice signInPath={SIGN_IN_PATH} account={me.adminNeedsCode} />
        ) : null}
        {children}
      </AdminShell>
    </AdminTheme>,
  );
}
