import type { ReactNode } from 'react';
import { preload } from 'react-dom';
import { loadBrand } from '../_api/brand';
import type { Me } from '../_api/me';
import { OrganizationIcon } from '../_brand/TabIcon';
import { companyFrame } from '../_brand/company-frame';
import { SIGN_IN_PATH, SIGN_OUT_PATH } from '../_auth/session';
import { LmsGone } from '../_lms/LmsGone';
import { LmsTab } from '../_lms/LmsTab';
import { lostOpenLms } from '../_lms/open-lms';
import { signInPage } from '../admin/_entry/state-screen';
import { StateScreen } from '../admin/_ui/StateCard';
import { nameOf } from '../admin/_guard/shell-data';
import { offersAdminArea } from '../admin/_guard/two-step';
import { loadAccount } from './_guard/account';
import { decideLearner, type LearnerState } from './_guard/decide';
import { loadLearner } from './_guard/who';
import { brandOf } from './_home/brand';
import { loadCoach } from './_home/coach';
import { currentTheme } from './_themes/current';
import { KeepTheme } from './_themes/kept-theme';
import { FrameTheme } from './_themes/same-theme';
import type { LearnerPerson, LearnerTheme } from './_themes/types';
import { LearnerStateScreen } from './_ui/LearnerMessage';
import { NoConnection } from './_ui/NoConnection';

const AUTH_PATHS = { signInPath: SIGN_IN_PATH, signOutPath: SIGN_OUT_PATH };

/** Asks for the picture behind the page before the style sheet does. */
function loadEarly(picture: string | null): void {
  if (picture !== null) {
    preload(picture, { as: 'image', fetchPriority: 'high' });
  }
}

/** The brand and its theme. The picture is asked for as soon as it is known, and doesn't wait for who is here. */
async function brandWithPicture() {
  const [brand, theme] = await Promise.all([loadBrand(), currentTheme()]);
  loadEarly(brand.background ?? theme.picture);
  return { ...brand, theme };
}

const personOf = (me: Me): LearnerPerson => ({
  name: nameOf(me),
  hasAdminAccess: offersAdminArea(me),
  canAssignCourses:
    me.permissions.includes('courses.manage') &&
    me.permissions.includes('people.read') &&
    me.permissions.includes('enrolments.manage')
      ? true
      : undefined,
  manyLms: me.manyLms,
});

/** Why the page cannot be shown to someone who is known, as a page of its own. Null: in the frame. */
async function pageInstead(state: LearnerState): Promise<ReactNode> {
  if (state.kind === 'signed_out') {
    return signInPage(true);
  }
  return state.kind === 'company_closed' ? (
    <StateScreen state={state} signInPath={null} signOutPath={null} />
  ) : null;
}

/** What this tab holds, and a word when it is not the LMS that was open before. */
async function aboutThisLms(id: string, name: string | null): Promise<ReactNode> {
  return (
    <>
      <LmsTab id={id} />
      {(await lostOpenLms(id)) ? <LmsGone name={name} /> : null}
    </>
  );
}

/** What comes with every page and has no place in it. The dialog is drawn only when it is needed. */
const Unseen = ({ logo, id }: { logo: string | null } & Pick<LearnerTheme, 'id'>) => (
  <>
    <OrganizationIcon logo={logo} />
    <KeepTheme id={id} />
    <NoConnection />
  </>
);

/** The theme's frame, and the page or why it cannot be shown. Each page checks again for itself. */
export default async function LearnerLayout({ children }: { children: ReactNode }) {
  const [who, account, { name, look, logo, background, theme }, coach] = await Promise.all([
    loadLearner(),
    loadAccount(),
    brandWithPicture(),
    loadCoach(),
  ]);
  const { Shell, ground, id } = theme;
  const decision = decideLearner(who);
  const frame = { account, brand: brandOf(ground), signOutPath: SIGN_OUT_PATH };
  if (decision.kind === 'state') {
    return (
      (await pageInstead(decision.state)) ?? (
        <Shell person={null} look={null} background={null} {...frame}>
          <LearnerStateScreen {...decision.state} {...AUTH_PATHS} />
        </Shell>
      )
    );
  }
  const { me } = decision;
  const brand = brandOf(ground, name);
  const thisLms = await aboutThisLms(me.organisationId, name);
  // Before the frame, so that it is there before anything in the page asks the server.
  return companyFrame(
    me.organisationId,
    <>
      {thisLms}
      <Shell
        {...frame}
        person={personOf(me)}
        brand={{ ...brand, picture: logo ?? brand.picture }}
        look={look}
        background={background}
        coach={coach}
      >
        <Unseen logo={logo} id={id} />
        <FrameTheme value={id}>{children}</FrameTheme>
      </Shell>
    </>,
  );
}
