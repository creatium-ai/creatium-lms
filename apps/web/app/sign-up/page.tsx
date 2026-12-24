import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { tabTitle } from '../(learner)/_home/brand';
import { CompanyMessage } from '../[company]/message';
import { signUpStatus } from '../_api/company-sign-up';
import { SIGN_IN_PATH } from '../_auth/session';
import { signInSettings } from '../_auth/settings';
import { entryBrand } from '../admin/_entry/state-screen';
import { START } from '../start/copy';
import { proofIn } from '../start/proof';
import { StartForm } from '../start/StartForm';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const status = await signUpStatus();
  const missing = !status.ok && status.failure.status === 404;
  return { title: tabTitle(missing ? 'Page not found' : START.title) };
}

export default async function StartPage() {
  const status = await signUpStatus();
  if (!status.ok) {
    if (status.failure.status === 404) {
      notFound();
    }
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
      passwordRequired={status.data.passwordRequired}
      checkedId={proofIn(await cookies())?.id}
    />
  );
}
