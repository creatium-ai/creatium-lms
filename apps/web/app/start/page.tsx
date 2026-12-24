import { redirect } from 'next/navigation';
import { COMPANY_SIGN_UP_PATH } from '../admin/_entry/copy';

/** Where the sign-up page was before. Links to it are in emails, bookmarks and other sites. */
export default function OldSignUpPage(): never {
  redirect(COMPANY_SIGN_UP_PATH);
}
