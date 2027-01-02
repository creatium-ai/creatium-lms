import { Suspense, type ReactNode } from 'react';
import { preload } from 'react-dom';
import { loadBrand, type BrandView } from '../_api/brand';
import type { Me } from '../_api/me';
import { OrganizationIcon } from '../_brand/TabIcon';
import { LearnerLayoutScope } from '../_brand/LearnerLayoutScope';
import { companyFrame, companyPictures } from '../_brand/company-frame';
import { PhoneCode } from '../_phone/Code';
import { phoneHome } from '../_phone/home';
import { SIGN_IN_PATH, SIGN_OUT_PATH } from '../_auth/session';
import { LmsTab } from '../_lms/LmsTab';
import { openPolicy } from '../_policies/open-policy';
import { LearnerPolicy } from '../_policies/PolicyScreen';
import { forLms } from '../_lms/page-param';
import { signInPage } from '../admin/_entry/state-screen';
import { StateScreen } from '../admin/_ui/StateCard';
import { nameOf } from '../admin/_guard/shell-data';
import { offersAdminArea } from '../admin/_guard/two-step';
import { loadAccount } from './_guard/account';
import { decideLearner, type LearnerState } from './_guard/decide';
import { loadLearner } from './_guard/who';
import { brandOf } from './_home/brand';
import { loadCoach } from './_home/coach';
import { UnsavedNote } from './_notes/UnsavedNote';
import { BarPhone } from './_themes/_shared/BarPhone';
import { currentTheme } from './_themes/current';
import { KeepTheme } from './_themes/kept-theme';
import { FrameTheme } from './_themes/same-theme';
import type { LearnerPerson, LearnerTheme, ShellProps } from './_themes/types';
import { LearnerStateScreen } from './_ui/LearnerMessage';
import { NoConnection } from './_ui/NoConnection';

/** Asks for the picture behind the page before the style sheet does. */
function loadEarly(picture: string | null): void {
  if (picture) {
    preload(picture, { as: 'image', fetchPriority: 'high' });
  }
}

/** Public theme pictures can load before the company is known. */
async function brandWithPicture() {
  const [brand, theme] = await Promise.all([loadBrand(), currentTheme()]);
  // A plain background has no picture to wait for.
  if (!brand.background && brand.layout?.ground !== 'plain') {
    loadEarly(theme.picture);
  }
  return { brand, theme };
}

/** Asked beside what the frame needs, so a page waits for nothing longer. */
async function policyFirst() {
  const who = decideLearner(await loadLearner());
  return who.kind === 'learner' ? openPolicy(who.me) : null;
}

async function loadFrame() {
  const [who, account, { brand, theme }, coach, policy] = await Promise.all([
    loadLearner(),
    loadAccount(),
    brandWithPicture(),
    loadCoach(),
    policyFirst(),
  ]);
  const decision = decideLearner(who);
  if (decision.kind === 'learner' && coach?.image?.startsWith('/learner-api/')) {
    const image = forLms(coach.image, decision.me.organisationId);
    return { decision, account, brand, theme, coach: { ...coach, image }, policy };
  }
  return { decision, account, brand, theme, coach, policy };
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
  hasCommunity: me.hasCommunity,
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

/** What comes with every page and has no place in it. The dialog is drawn only when it is needed. */
const Unseen = ({
  logo,
  icon,
  id,
}: Pick<BrandView, 'logo' | 'icon'> & Pick<LearnerTheme, 'id'>) => (
  <>
    <OrganizationIcon icon={icon} logo={logo} />
    <KeepTheme id={id} />
    <NoConnection />
    <UnsavedNote />
  </>
);

async function Phone() {
  const address = await phoneHome();
  return (
    address && (
      <BarPhone>
        <PhoneCode address={address} />
      </BarPhone>
    )
  );
}

/** It comes when its address is known, and holds up nothing else. */
const PHONE = (
  <Suspense fallback={null}>
    <Phone />
  </Suspense>
);

interface InFrame extends Pick<LearnerTheme, 'Shell'> {
  state: LearnerState;
  frame: Pick<ShellProps, 'account' | 'brand' | 'signOutPath'>;
}

/** Why the page cannot be shown, in the frame of the theme. */
const StateInFrame = ({ state, Shell, frame }: InFrame) => (
  <Shell person={null} look={null} background={null} {...frame}>
    <LearnerStateScreen {...state} signInPath={SIGN_IN_PATH} signOutPath={SIGN_OUT_PATH} />
  </Shell>
);

/** Nothing to choose while a policy waits, nor for who came from another LMS for one course. */
const isAlone = (me: Me, policy: unknown): boolean =>
  policy !== null || me.onlyCourse !== undefined;

/** The pictures of the company, with the one behind everything asked for at once. */
function earlyPictures(...of: Parameters<typeof companyPictures>) {
  const pictures = companyPictures(...of);
  loadEarly(pictures.background);
  return pictures;
}

/** The theme's frame, and the page or why it cannot be shown. Each page checks again for itself. */
export default async function LearnerLayout({ children }: { children: ReactNode }) {
  const { decision, account, brand: view, theme, coach, policy } = await loadFrame();
  const { Shell, ground, id } = theme;
  const frame = { account, brand: brandOf(ground), signOutPath: SIGN_OUT_PATH };
  if (decision.kind === 'state') {
    return (
      (await pageInstead(decision.state)) ?? (
        <StateInFrame {...decision} Shell={Shell} frame={frame} />
      )
    );
  }
  const { me } = decision;
  const { logo, icon, background } = earlyPictures(view, me.organisationId);
  const alone = isAlone(me, policy);
  return companyFrame(
    me.organisationId,
    <>
      {/* First, so that it is there before anything in the page asks the server. */}
      <LmsTab id={me.organisationId} />
      <LearnerLayoutScope layout={view.layout}>
        <Shell
          {...frame}
          person={alone ? null : personOf(me)}
          brand={{ ...brandOf(ground, view.name), ...(logo ? { picture: logo } : {}) }}
          look={view.look}
          background={background}
          coach={alone ? null : coach}
          phone={alone ? undefined : PHONE}
        >
          <Unseen key={me.organisationId} icon={icon} logo={logo} id={id} />
          <FrameTheme value={id}>
            {policy ? <LearnerPolicy policy={policy} /> : children}
          </FrameTheme>
        </Shell>
      </LearnerLayoutScope>
    </>,
  );
}
