import type { JSX } from 'react';
import { companySignUp } from '../../../_api/company';
import { GOOGLE_PROBLEMS, type GoogleProblem } from '../../../_auth/google-problem';
import { safeReturnTo } from '../../../_auth/return-to';
import { COMPANY_SIGN_UP_PATH, ENTRY_COPY } from '../../../admin/_entry/copy';
import { GoogleProblemCard } from '../../../admin/_entry/GoogleProblemCard';
import { entryBrand } from '../../../admin/_entry/state-screen';

export const metadata = { title: ENTRY_COPY.signIn, robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const isProblem = (value: unknown): value is GoogleProblem =>
  GOOGLE_PROBLEMS.some((known) => known === value);

/** Why Google did not sign somebody in, with the way back to where they were. */
export default async function GoogleProblemPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<JSX.Element> {
  const { reason, from } = await props.searchParams;
  return (
    <GoogleProblemCard
      brand={entryBrand()}
      reason={isProblem(reason) ? reason : 'failed'}
      from={safeReturnTo(typeof from === 'string' ? from : null)}
      signUpPath={companySignUp() ? COMPANY_SIGN_UP_PATH : null}
    />
  );
}
