import { notFound, redirect } from 'next/navigation';
import { learnerNotFoundPage, learnerTitle } from '../(learner)/_guard/learner-page';
import { tabTitle } from '../(learner)/_home/brand';
import { CATALOG_PATH, LEARNER_HOME } from '../(learner)/_ui/routes';
import LearnerLayout from '../(learner)/layout';
import { companyAddresses, readCompany } from '../_api/company';
import { companyBrand } from '../_api/company-brand';
import { loadMe, type MeResult } from '../_api/me';
import { joinPath } from '../_join/copy';
import { isAnotherOfMine } from '../_lms/address';
import { openLmsPath } from '../_lms/paths';
import { ENTRY_COPY } from '../admin/_entry/copy';
import { signInPage } from '../admin/_entry/state-screen';
import { offersAdminArea } from '../admin/_guard/two-step';
import { ADMIN_HOME } from '../admin/_menu/menu';
import { CompanyMessage } from './message';

const MissingPage = learnerNotFoundPage();
const missingTitle = learnerTitle(null);

/** What the learner area shows for an address nothing lives at, sign-in included. */
const learnerMissing = async () => LearnerLayout({ children: await MissingPage({}) });

type Asked = Partial<Record<'to' | 'report', string | string[]>>;

interface PageProps {
  params: Promise<{ company: string }>;
  searchParams?: Promise<Asked>;
}

export async function generateMetadata({ params }: PageProps) {
  if (!companyAddresses()) {
    return missingTitle({});
  }
  const result = await readCompany((await params).company);
  if (result.ok) {
    return { title: `${ENTRY_COPY.signIn} · ${result.data.name}` };
  }
  return { title: tabTitle(result.failure.status === 404 ? 'Page not found' : ENTRY_COPY.signIn) };
}

/** Where someone who is not signed out goes from a company's address. */
async function wayOn(who: MeResult, company: string, asked?: Asked): Promise<string> {
  if (who.kind !== 'ok') {
    return LEARNER_HOME;
  }
  const { to, report } = asked ?? {};
  // Check membership even with one LMS, so a link never shows another company's figures.
  if (to === 'analytics' || to === CATALOG_PATH) {
    return openLmsPath({ address: company, to, ...(typeof report === 'string' && { report }) });
  }
  if (await isAnotherOfMine(who.me, company)) {
    return openLmsPath({ address: company });
  }
  return offersAdminArea(who.me) ? ADMIN_HOME : LEARNER_HOME;
}

/**
 * A company address changes sign-in, and opens the LMS for an account that belongs to it. Anyone
 * else who is signed in goes to their own home.
 */
export default async function CompanyPage({ params, searchParams }: PageProps) {
  if (!companyAddresses()) {
    return learnerMissing();
  }
  const { company } = await params;
  const [result, who] = await Promise.all([readCompany(company), loadMe()]);
  if (!result.ok) {
    if (result.failure.status !== 404) {
      return <CompanyMessage kind="unreachable" />;
    }
    // Someone who is signed in keeps the menu.
    if (who.kind === 'ok') {
      return learnerMissing();
    }
    notFound();
  }
  if (who.kind !== 'signed_out') {
    redirect(await wayOn(who, company, await searchParams));
  }
  const { ownSignIn, joining } = result.data;
  return signInPage(true, companyBrand(company, result.data), {
    ownSignIn,
    joinAt: joining && joinPath(company),
  });
}
