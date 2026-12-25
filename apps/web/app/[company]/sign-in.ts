import type { CompanySignIn } from '@open-lms/contracts';
import type { ReactNode } from 'react';
import { signInPage } from '../admin/_entry/state-screen';

/** Sign-in with a company's name, colors and pictures. It leads back to the page it is shown on. */
export function companySignInPage(company: string, page: CompanySignIn): ReactNode {
  const { name, logo, look, signIn } = page;
  const base = `/learner-api/companies/${company}`;
  const picture = logo && `${base}/logo?v=${logo.version}`;
  const photo = signIn && `${base}/sign-in?v=${signIn.version}`;
  return signInPage(true, { name, picture, look, photo, showName: true });
}
