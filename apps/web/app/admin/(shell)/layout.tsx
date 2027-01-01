import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { loadBrand } from '../../_api/brand';
import { loadMe, type Me } from '../../_api/me';
import { SIGN_IN_PATH, SIGN_OUT_PATH } from '../../_auth/session';
import { entryBrand, stateScreen } from '../_entry/state-screen';
import { OrganizationIcon } from '../../_brand/TabIcon';
import { companyFrame, companyPictures } from '../../_brand/company-frame';
import { LmsTab } from '../../_lms/LmsTab';
import { openPolicy, type OpenPolicy } from '../../_policies/open-policy';
import { AdminPolicy } from '../../_policies/PolicyScreen';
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

/** What an admin has to accept first, on a page of its own: no menu to pass it by. */
async function policyPage(me: Me, policy: OpenPolicy) {
  const brand = await loadBrand();
  const { logo, icon } = companyPictures(brand, me.organisationId);
  return companyFrame(
    me.organisationId,
    <AdminTheme look={brand.look}>
      <LmsTab id={me.organisationId} />
      <OrganizationIcon key={me.organisationId} icon={icon} logo={logo} />
      <AdminPolicy policy={policy} />
    </AdminTheme>,
  );
}

/** The shell as it is for someone who may go on. */
async function shellFor(me: Me, children: ReactNode) {
  // Not waited for: the shell opens without the way to connect an assistant, which follows.
  const connect = connectWay(me);
  const [preferences, brand] = await Promise.all([readPreferences(), loadBrand()]);
  const { look } = brand;
  const { logo, icon, background } = companyPictures(brand, me.organisationId);
  const data = shellData(me, { ...preferences, signOutPath: SIGN_OUT_PATH });
  return companyFrame(
    me.organisationId,
    <AdminTheme look={look}>
      <LmsTab id={me.organisationId} />
      <OrganizationIcon key={me.organisationId} icon={icon} logo={logo} />
      <AdminShell
        data={data}
        logo={logo}
        icon={icon}
        background={background}
        brand={entryBrand()}
        look={look}
        connect={connect}
      >
        {children}
      </AdminShell>
    </AdminTheme>,
  );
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
  const policy = await openPolicy(me);
  if (policy !== null) {
    return policyPage(me, policy);
  }
  await openSetupFirst(me);
  return shellFor(
    me,
    <>
      {twoStep === 'notice' ? (
        <TwoStepNotice signInPath={SIGN_IN_PATH} account={me.adminNeedsCode} />
      ) : null}
      {children}
    </>,
  );
}
