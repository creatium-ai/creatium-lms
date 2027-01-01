import 'server-only';
import { fetchMe } from '../_api/me';
import { accessTokenOf } from './access-cookie';
import { apiBaseUrl } from './api-address';
import { holdsSignIn, REFRESH_TOKEN_COOKIE, type CookieReader } from './token-cookies';

/** Who is signed in to this browser, beside somebody who comes from another LMS now. */
export type Here = 'nobody' | 'same' | { name: string | null };

const meOf = (token: string | null) =>
  fetchMe({ token, renewalPending: false, baseUrl: apiBaseUrl(), company: {} });

/** When it cannot be told who it is, it is somebody else: then the person is asked. */
export async function whoIsHere(jar: CookieReader, visitToken: string): Promise<Here> {
  if (!holdsSignIn(jar)) {
    return 'nobody';
  }
  const here = await meOf(accessTokenOf(jar));
  if (here.kind === 'signed_out' && !jar.get(REFRESH_TOKEN_COOKIE)?.value) {
    return 'nobody';
  }
  if (here.kind !== 'ok') {
    return { name: null };
  }
  const { id, displayName, email, onlyCourse } = here.me;
  // Only who came from another LMS can come from there again.
  if (onlyCourse === undefined) {
    return { name: displayName ?? email };
  }
  const visitor = await meOf(visitToken);
  return visitor.kind === 'ok' && visitor.me.id === id ? 'same' : { name: displayName };
}
