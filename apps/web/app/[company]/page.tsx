import { notFound, redirect } from 'next/navigation';
import { learnerNotFoundPage, learnerTitle } from '../(learner)/_guard/learner-page';
import { tabTitle } from '../(learner)/_home/brand';
import { LEARNER_HOME } from '../(learner)/_ui/routes';
import LearnerLayout from '../(learner)/layout';
import { companyAddresses, readCompany } from '../_api/company';
import { loadMe, type Me, type MeResult } from '../_api/me';
import { readMyLms } from '../_api/my-lms';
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

/** Whether it is one of the account's other LMSs. Asked only of those who may have one. */
async function isAnotherOfMine({ manyLms }: Me, address: string): Promise<boolean> {
  const mine = manyLms ? await readMyLms() : null;
  return !!mine?.ok && mine.data.items.some(({ slug, open }) => slug === address && !open);
}

/** Where someone who is not signed out goes from a company's address. */
async function wayOn(who: MeResult, company: string): Promise<string> {
  if (who.kind !== 'ok') {
    return LEARNER_HOME;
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
    redirect(await wayOn(who, company));
  }
  const { name, logo, look, signIn } = result.data;
  const base = `/learner-api/companies/${company}`;
  const picture = logo && `${base}/logo?v=${logo.version}`;
  const photo = signIn && `${base}/sign-in?v=${signIn.version}`;
  return signInPage(true, { name, picture, look, photo, showName: true });
}
