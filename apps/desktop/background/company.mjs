/* global localStorage, location, fetch, AbortSignal */
export const validId = (value) =>
  typeof value === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value);

export async function pageCompany(page) {
  const id = await page.executeJavaScriptInIsolatedWorld(1001, [
    { code: "localStorage.getItem('lms_open')" },
  ]);
  return validId(id) ? id : undefined;
}

// Only an absent cookie permits the server's default. Ambiguous cookies fail closed.
export async function companyCookie(session, url) {
  const cookies = await session.cookies.get({ url, name: 'lms_company' });
  if (!cookies.length) {
    return;
  }
  return cookies.length === 1 && validId(cookies[0].value) ? cookies[0].value : null;
}

// Runs in the isolated world. The API rejects ?lms when its chosen company differs.
// For actions without their own API request, check one response and keep no data.
async function confirm(origin, id, calendar) {
  const current = () => location.origin === origin && localStorage.getItem('lms_open') === id;
  if (!current()) {
    return false;
  }
  const path = calendar ? 'calendar-link' : 'courses';
  const response = await fetch('/learner-api/me/' + path + '?lms=' + id, {
    method: 'GET',
    mode: 'same-origin',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
    headers: { accept: 'application/json' },
  });
  if (!response.ok) {
    return false;
  }
  const body = await response.json();
  const valid = calendar
    ? body.since === null || typeof body.since === 'string'
    : Array.isArray(body.items);
  return valid && current();
}

export async function confirmPage(page, origin, id, calendar = false) {
  const args = JSON.stringify([origin, id, calendar]);
  const code = '(' + confirm.toString() + ')(...' + args + ')';
  return (await page.executeJavaScriptInIsolatedWorld(1001, [{ code }])) === true;
}
