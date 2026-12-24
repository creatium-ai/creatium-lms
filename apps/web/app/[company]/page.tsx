import { notFound, redirect } from 'next/navigation';
import { learnerNotFoundPage, learnerTitle } from '../(learner)/_guard/learner-page';
import { tabTitle } from '../(learner)/_home/brand';
import { LEARNER_HOME } from '../(learner)/_ui/routes';
import LearnerLayout from '../(learner)/layout';
import { companyAddresses, readCompany } from '../_api/company';
import { loadMe } from '../_api/me';
import { BrandTheme } from '../_brand/BrandTheme';
import { ENTRY_COPY } from '../admin/_entry/copy';
import { signInPage } from '../admin/_entry/state-screen';
import { offersAdminArea } from '../admin/_guard/two-step';
import { ADMIN_HOME } from '../admin/_menu/menu';
import { CompanyMessage } from './message';

const MissingPage = learnerNotFoundPage();
const missingTitle = learnerTitle(null);

/** What the learner area shows for an address nothing lives at, sign-in included. */
const learnerMissing = async () => LearnerLayout({ children: await MissingPage({}) });

interface PageProps {
  params: Promise<{ company: string }>;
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

/** A company address changes sign-in only. Home always uses the person's own organisation. */
export default async function CompanyPage({ params }: PageProps) {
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
    redirect(who.kind === 'ok' && offersAdminArea(who.me) ? ADMIN_HOME : LEARNER_HOME);
  }
  const { name, logo, look } = result.data;
  const picture = logo && `/learner-api/companies/${company}/logo?v=${logo.version}`;
  const signIn = await signInPage(true, { name, picture, showName: true });
  return <BrandTheme look={look}>{signIn}</BrandTheme>;
}
