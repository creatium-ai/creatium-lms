import type { CompanySignIn } from '@open-lms/contracts';
import { notFound, redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { learnerNotFoundPage, learnerTitle } from '../(learner)/_guard/learner-page';
import { tabTitle } from '../(learner)/_home/brand';
import { CATALOG_PATH, LEARNER_HOME } from '../(learner)/_ui/routes';
import LearnerLayout from '../(learner)/layout';
import { companyAddresses, readCompany } from '../_api/company';
import { companyBrand } from '../_api/company-brand';
import { loadMe, type MeResult } from '../_api/me';
import { joinPath } from '../_join/copy';
import { InLanguage } from '../_language/LanguageProvider';
import { pageLanguage, pageTexts } from '../_language/page-language';
import { isAnotherOfMine } from '../_lms/address';
import { openLmsPath } from '../_lms/paths';
import { signInPage } from '../admin/_entry/state-screen';
import { ENTRY_WORDS } from '../admin/_entry/words';
import { offersAdminArea } from '../admin/_guard/two-step';
import { ADMIN_HOME } from '../admin/_menu/menu';
import { MESSAGE_WORDS } from '../admin/_ui/words';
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
    const { signIn } = await pageTexts(ENTRY_WORDS, result.data.language);
    return { title: `${signIn} · ${result.data.name}` };
  }
  const title =
    result.failure.status === 404
      ? (await pageTexts(MESSAGE_WORDS)).noPage
      : (await pageTexts(ENTRY_WORDS)).signIn;
  return { title: tabTitle(title) };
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

/** The frame of the page cannot know whose address this is, so the page itself says its language. */
async function inCompanyLanguage({ language: theirs }: CompanySignIn, page: ReactNode) {
  if (!theirs) {
    return page;
  }
  const { language } = await pageLanguage(theirs);
  return <InLanguage language={language}>{page}</InLanguage>;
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
  const page = await signInPage(true, companyBrand(company, result.data), {
    ownSignIn,
    joinAt: joining && joinPath(company),
  });
  return inCompanyLanguage(result.data, page);
}
