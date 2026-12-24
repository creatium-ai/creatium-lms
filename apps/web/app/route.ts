import { redirect } from 'next/navigation';
import { homeOf } from './_api/home';
import { loadMe } from './_api/me';
import { frontPage } from './_site/front-page';
import { showsFrontPage } from './_site/settings';

export const dynamic = 'force-dynamic';

/**
 * The LMS's bare address leads to the person's own home.
 * Visitors get the front page instead, where the install has turned it on.
 */
export async function GET(): Promise<Response> {
  const me = await loadMe();
  if (me.kind === 'signed_out' && showsFrontPage()) {
    return frontPage();
  }
  redirect(homeOf(me));
}
