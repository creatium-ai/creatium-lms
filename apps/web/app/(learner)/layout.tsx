import { Suspense, type ReactNode } from 'react';
import { preload } from 'react-dom';
import { loadBrand, type BrandView } from '../_api/brand';
import type { Me } from '../_api/me';
import { OrganizationIcon } from '../_brand/TabIcon';
import { companyFrame, companyPictures } from '../_brand/company-frame';
import { PhoneCode } from '../_phone/Code';
import { phoneHome } from '../_phone/home';
import { SIGN_IN_PATH, SIGN_OUT_PATH } from '../_auth/session';
import { LmsTab } from '../_lms/LmsTab';
import { forLms } from '../_lms/page-param';
import { signInPage } from '../admin/_entry/state-screen';
import { StateScreen } from '../admin/_ui/StateCard';
import { nameOf } from '../admin/_guard/shell-data';
import { offersAdminArea } from '../admin/_guard/two-step';
import { loadCatalog } from './learner/catalog/load';
import { loadAccount } from './_guard/account';
import { decideLearner, type LearnerState } from './_guard/decide';
import { loadLearner } from './_guard/who';
import { brandOf } from './_home/brand';
import { loadCoach } from './_home/coach';
import { BarPhone } from './_themes/_shared/BarPhone';
import { currentTheme } from './_themes/current';
import { KeepTheme } from './_themes/kept-theme';
import { FrameTheme } from './_themes/same-theme';
import type { LearnerPerson, LearnerTheme } from './_themes/types';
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
  if (!brand.background) {
    loadEarly(theme.picture);
  }
  return { brand, theme };
}

async function loadFrame() {
  const [who, account, { brand, theme }, coach, catalog] = await Promise.all([
    loadLearner(),
    loadAccount(),
    brandWithPicture(),
    loadCoach(),
    loadCatalog(),
  ]);
  const decision = decideLearner(who);
  const hasCatalog = catalog.ok && catalog.data.available;
  if (decision.kind === 'learner' && coach?.image?.startsWith('/learner-api/')) {
    const image = forLms(coach.image, decision.me.organisationId);
    return { decision, account, brand, theme, hasCatalog, coach: { ...coach, image } };
  }
  return { decision, account, brand, theme, hasCatalog, coach };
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

/** The theme's frame, and the page or why it cannot be shown. Each page checks again for itself. */
export default async function LearnerLayout({ children }: { children: ReactNode }) {
  const { decision, account, brand: view, theme, hasCatalog, coach } = await loadFrame();
  const { Shell, ground, id } = theme;
  const frame = { account, brand: brandOf(ground), signOutPath: SIGN_OUT_PATH };
  if (decision.kind === 'state') {
    const { state } = decision;
    return (
      (await pageInstead(state)) ?? (
        <Shell person={null} look={null} background={null} {...frame}>
          <LearnerStateScreen {...state} signInPath={SIGN_IN_PATH} signOutPath={SIGN_OUT_PATH} />
        </Shell>
      )
    );
  }
  const { me } = decision;
  const { logo, icon, background } = companyPictures(view, me.organisationId);
  loadEarly(background);
  const brand = brandOf(ground, view.name);
  // Before the frame, so that it is there before anything in the page asks the server.
  return companyFrame(
    me.organisationId,
    <>
      <LmsTab id={me.organisationId} />
      <Shell
        {...frame}
        person={{ ...personOf(me), hasCatalog }}
        brand={{ ...brand, picture: logo ?? brand.picture }}
        look={view.look}
        background={background}
        coach={coach}
        phone={PHONE}
      >
        <Unseen key={me.organisationId} icon={icon} logo={logo} id={id} />
        <FrameTheme value={id}>{children}</FrameTheme>
      </Shell>
    </>,
  );
}
