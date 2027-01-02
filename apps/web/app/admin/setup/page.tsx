import type { MailSettings } from '@open-lms/contracts';
import { redirect } from 'next/navigation';
import { installTheme } from '../../(learner)/_themes';
import { currentTheme } from '../../(learner)/_themes/current';
import type { ApiFailure } from '../../_api/admin-call';
import { loadBrand } from '../../_api/brand';
import { companyAddresses } from '../../_api/company';
import { fetchCourse } from '../../_api/courses';
import { fetchMailStatus } from '../../_api/invites';
import { loadMe, type Me, type MeResult } from '../../_api/me';
import { fetchSetup } from '../../_api/setup';
import { OrganizationIcon } from '../../_brand/TabIcon';
import { LmsTab } from '../../_lms/LmsTab';
import { openLmsPath } from '../../_lms/paths';
import { signInSettings } from '../../_auth/settings';
import { entryBrand, stateScreen } from '../_entry/state-screen';
import { abilitiesOf } from '../(shell)/courses/_course/abilities';
import { ownerOf } from '../(shell)/courses/_new/kept-course';
import { decideShell } from '../_guard/decide';
import { mailSettingsFor } from '../_guard/mail';
import { ADMIN_TITLE, adminTabTitle } from '../_ui/brand';
import { STATE_COPY } from '../_ui/state-copy';
import { PageRefused } from '../_ui/pages';
import { StateMain } from '../_ui/StateCard.styles';
import { SetupWizard } from './SetupWizard';
import { COPY } from './copy';
import { photoOfTheme } from './picture';
import { keptFrom, newLmsIn } from './steps';

function noAccess() {
  return (
    <StateMain>
      <PageRefused label={COPY.title} />
    </StateMain>
  );
}

function readProblem(problem: ApiFailure) {
  switch (problem.kind) {
    case 'forbidden':
      return noAccess();
    case 'account':
      return stateScreen({ kind: problem.state, requestId: null });
    case 'signed_out':
      return stateScreen({ kind: 'signed_out', requestId: null });
    case 'unavailable':
      return stateScreen({
        kind: problem.reason === 'auth' ? 'auth_unavailable' : 'unreachable',
        requestId: null,
      });
    default:
      return stateScreen({
        kind: 'error',
        requestId: 'requestId' in problem ? problem.requestId : null,
      });
  }
}

type Params = Record<string, string | string[] | undefined>;

const valuesIn =
  (params: Params = {}) =>
  (name: string): string[] =>
    [params[name] ?? []].flat();

/** Where the company's people go: its own address, or the install's. */
function addressOf(slug: string | null): string | null {
  const web = signInSettings()?.webUrl ?? null;
  return web !== null && slug !== null && companyAddresses() ? `${web}/${slug}` : web;
}

/** Null where the server sets email, or it cannot be saved here. Then setup does not ask for it. */
async function ownMailSettings(me: Me): Promise<MailSettings | null> {
  const mail = await mailSettingsFor(me);
  return mail.ok && mail.data.source !== 'server' && !mail.data.needsKey ? mail.data : null;
}

// Setup stands outside the shell and has no menu entry.
export async function generateMetadata() {
  const decision = decideShell(await loadMe());
  if (decision.kind === 'state') {
    return { title: `${STATE_COPY[decision.state.kind].title} · ${ADMIN_TITLE}` };
  }
  if (!decision.me.permissions.includes('platform.manage')) {
    return { title: `${COPY.noAccess} · ${ADMIN_TITLE}` };
  }
  return { title: adminTabTitle(COPY.title, (await loadBrand()).name) };
}

const firstOf = (name: string | null): string | null => name?.trim().split(/\s+/)[0] || null;

interface PageProps {
  searchParams?: Promise<Params>;
}

/** The name of the course that an earlier step added. The address has only its id. */
async function titleIn(asked: PageProps['searchParams']): Promise<string | undefined> {
  const { course } = keptFrom({ getAll: valuesIn(await asked) });
  const found = course ? await fetchCourse(course) : null;
  return found?.ok ? found.data.title : undefined;
}

/** Setup of a new LMS never shows another one, also when that was opened in a second tab. */
async function openItsOwn(asked: PageProps['searchParams'], who: MeResult): Promise<void> {
  const made = newLmsIn({ getAll: valuesIn(await asked) });
  if (made !== undefined && who.kind === 'ok' && who.me.organisationId !== made) {
    redirect(openLmsPath({ id: made }, { setup: true }));
  }
}

const readAll = (me: Me) =>
  Promise.all([fetchSetup(), loadBrand(), currentTheme(), fetchMailStatus(), ownMailSettings(me)]);

export default async function Setup({ searchParams }: PageProps = {}) {
  const who = await loadMe();
  await openItsOwn(searchParams, who);
  const decision = decideShell(who);
  if (decision.kind === 'state') {
    return stateScreen(decision.state);
  }
  const { organisationId, permissions, displayName, email } = decision.me;
  if (!permissions.includes('platform.manage')) {
    return noAccess();
  }
  const [result, brand, theme, mail, ownMail] = await readAll(decision.me);
  if (!result.ok) {
    return readProblem(result);
  }
  return (
    <>
      <LmsTab id={organisationId} />
      <OrganizationIcon key={`icon-${organisationId}`} icon={brand.icon} logo={brand.logo} />
      <SetupWizard
        key={organisationId}
        organisationId={organisationId}
        owner={ownerOf(decision.me)}
        initial={result.data}
        product={entryBrand()}
        brand={brand}
        canReadWebsite={permissions.includes('org.manage')}
        fallback={installTheme().id}
        standard={photoOfTheme(theme)}
        person={displayName?.trim() || email}
        firstName={firstOf(displayName)}
        address={addressOf(result.data.slug)}
        // A status that could not be read is no reason to say mail is off.
        mailReady={mail.ok ? mail.data.configured : true}
        mail={ownMail}
        courseTitle={await titleIn(searchParams)}
        canEnrol={abilitiesOf(permissions).enrol}
      />
    </>
  );
}
