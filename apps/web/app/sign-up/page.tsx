import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { tabTitle } from '../(learner)/_home/brand';
import { CompanyMessage } from '../[company]/message';
import { signUpStatus } from '../_api/company-sign-up';
import { offersGoogle } from '../_auth/google';
import { SIGN_IN_PATH } from '../_auth/session';
import { signInSettings } from '../_auth/settings';
import { asksGoogleCompany, googleCompanyIn } from '../_lms/google-company';
import { entryBrand } from '../admin/_entry/state-screen';
import { START } from '../start/copy';
import { StartForm } from '../start/StartForm';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const status = await signUpStatus();
  const missing = !status.ok && status.failure.status === 404;
  return { title: tabTitle(missing ? 'Page not found' : START.title) };
}

/** Next draws the page again after an action that sets a cookie. */
const isAfterAction = async (): Promise<boolean> => (await headers()).has('next-action');

interface PageProps {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

/** After Google only the company is left to ask. The ticket itself stays in its cookie. */
async function provenByGoogle(query: PageProps['searchParams']) {
  const kept = asksGoogleCompany((await query) ?? {})
    ? googleCompanyIn(await cookies())
    : undefined;
  return kept && { email: kept.email, name: kept.name };
}

export default async function StartPage({ searchParams }: PageProps = {}) {
  const status = await signUpStatus();
  if (!status.ok && status.failure.status === 404) {
    notFound();
  }
  // Someone half way keeps their form, even if this one question got no answer.
  if (!status.ok && !(await isAfterAction())) {
    return <CompanyMessage kind="unreachable" />;
  }
  const settings = signInSettings();
  if (!settings) {
    notFound();
  }
  return (
    <StartForm
      brand={entryBrand()}
      origin={settings.webUrl}
      signInPath={SIGN_IN_PATH}
      passwordRequired={status.ok ? status.data.passwordRequired : undefined}
      google={status.ok && !status.data.passwordRequired ? offersGoogle() : Promise.resolve(false)}
      proven={await provenByGoogle(searchParams)}
    />
  );
}
