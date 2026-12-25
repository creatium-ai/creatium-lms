import { redirect } from 'next/navigation';
import { homeOf } from './_api/home';
import { loadMe } from './_api/me';
import { frontPage } from './_site/front-page';
import { showsFrontPage } from './_site/settings';
import { SITE_SIGN_IN_PATH } from './admin/_entry/copy';

export const dynamic = 'force-dynamic';

/**
 * The LMS's bare address leads to the person's own home.
 * Visitors get the front page instead, where the install has turned it on.
 */
export async function GET(): Promise<Response> {
  const me = await loadMe();
  if (me.kind === 'signed_out') {
    // That page leads on to the person's own home. The admin area would refuse a learner.
    return showsFrontPage() ? frontPage() : redirect(SITE_SIGN_IN_PATH);
  }
  redirect(homeOf(me));
}
