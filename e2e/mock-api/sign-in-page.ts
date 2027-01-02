// Keycloak's sign-in page, as far as the LMS reads it: a password, Google, and a company sign-in.
export const SIGN_IN_PAGE_PATH = '/realms/lms/protocol/openid-connect/auth';
const SIGN_OUT_PAGE_PATH = '/realms/lms/protocol/openid-connect/logout';

/** Where Keycloak's sign-out page sends the browser next. Only ever back to this machine. */
export function afterSignOut(url: URL): string | null {
  const back = url.searchParams.get('post_logout_redirect_uri') ?? '';
  const isOurs = URL.canParse(back) && new URL(back).hostname === 'localhost';
  return isOurs && url.pathname === SIGN_OUT_PAGE_PATH ? back : null;
}

const button = (alias: string, name: string): string =>
  `<li><a id="social-${alias}" href="/realms/lms/broker/${alias}/login?client_id=lms-web&amp;tab_id=x">
    <span>Sign in with ${name}</span></a></li>`;

export const SIGN_IN_PAGE = `<!doctype html><title>Sign in</title><link rel="icon" href="data:,">
  <form><input name="username"><input id="password" name="password" type="password"></form>
  <ul>${button('google', 'Google')}${button('work-sso', 'Müller &amp; Söhne')}</ul>`;
