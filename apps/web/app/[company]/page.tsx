import { notFound, redirect } from 'next/navigation';
import { learnerNotFoundPage, learnerTitle } from '../(learner)/_guard/learner-page';
import { tabTitle } from '../(learner)/_home/brand';
import { LEARNER_HOME } from '../(learner)/_ui/routes';
import LearnerLayout from '../(learner)/layout';
import { companyAddresses, readCompany } from '../_api/company';
import { companyBrand } from '../_api/company-brand';
import { homeOf } from '../_api/home';
import { loadMe, type MeResult } from '../_api/me';
import { readMyLms } from '../_api/my-lms';
import { SIGN_OUT_PATH } from '../_auth/session';
import { openLmsPath } from '../_lms/paths';
import { ENTRY_COPY } from '../admin/_entry/copy';
import { signInPage } from '../admin/_entry/state-screen';
import { CompanyMessage } from './message';
import { NotMine } from './NotMine';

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

/**
 * Where someone who is not signed out goes from a company's address. Null: it is not theirs, and
 * they are told so. A list that does not come, or is empty, says nothing about that.
 */
async function wayOn(who: MeResult, company: string): Promise<string | null> {
  if (who.kind !== 'ok') {
    return LEARNER_HOME;
  }
  const mine = await readMyLms();
  if (!mine.ok || mine.data.items.length === 0) {
    return homeOf(who);
  }
  const here = mine.data.items.find(({ slug }) => slug === company);
  if (!here) {
    return null;
  }
  return here.open ? homeOf(who) : openLmsPath({ address: company });
}

/**
 * A company address changes sign-in, and opens the LMS for an account that belongs to it. Anyone
 * else who is signed in hears that it is not theirs.
 */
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
    const next = await wayOn(who, company);
    if (next !== null) {
      redirect(next);
    }
    return <NotMine company={result.data.name} home={homeOf(who)} signOutPath={SIGN_OUT_PATH} />;
  }
  const { ownSignIn } = result.data;
  return signInPage(true, companyBrand(company, result.data), { ownSignIn });
}
