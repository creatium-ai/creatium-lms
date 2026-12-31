import type { NextRequest } from 'next/server';
import { CATALOG_PATH, LEARNER_HOME, coursePath, itemPath } from '../../../(learner)/_ui/routes';
import type { MeResult } from '../../../_api/me';
import { readMyLms } from '../../../_api/my-lms';
import { sendTo } from '../../../_auth/answers';
import { ADMIN_DOWNLOADS, LEARNER_DOWNLOADS, desktopLink } from '../../../_desktop/links';
import { wantedHome } from '../../../_lms/after-sign-in';
import { enter, whoIn } from '../../../_lms/enter';
import { MY_LMS_PATH, OPEN_SETUP } from '../../../_lms/paths';
import { canOpen } from '../../../admin/_menu/access';
import { entryByKey } from '../../../admin/_menu/menu';
import { newLmsSetup } from '../../../admin/setup/steps';

/** Our own lists open an LMS by its id. A link on another site must not choose for the person. */
const chosenElsewhere = (request: NextRequest): boolean =>
  request.nextUrl.searchParams.has('id') && request.headers.get('sec-fetch-site') === 'cross-site';

function signInForDownload(asked: URLSearchParams) {
  const link = desktopLink(asked.get('address'), asked.get('desktop'));
  return link && !asked.has('id') ? sendTo(link.signIn) : null;
}

/** The course a link names, or the item in it. */
const learningAt = (asked: URLSearchParams): string | null => {
  if (asked.get('desktop') === '1') {
    return LEARNER_DOWNLOADS;
  }
  if (!asked.has('id') && asked.get('to') === CATALOG_PATH) {
    return CATALOG_PATH;
  }
  const [course, item] = ['course', 'item'].map((name) =>
    encodeURIComponent(asked.get(name) ?? ''),
  );
  if (!course) {
    return null;
  }
  return item ? itemPath(course, item) : coursePath(course);
};

/** If the manager lost access, the API may have answered for another company. */
function openAnalytics(who: MeResult, companyId: string): Response {
  if (who.kind !== 'ok' || who.me.organisationId !== companyId) {
    return sendTo(MY_LMS_PATH);
  }
  const analytics = entryByKey('analytics');
  return enter(who, undefined, canOpen(who.me, analytics) ? () => analytics.path : undefined);
}

async function openCompany(id: string, asked: URLSearchParams) {
  const who = await whoIn({ open: id });
  if (who.kind === 'signed_out') {
    return signInForDownload(asked) ?? enter(who);
  }
  if (asked.get('desktop') === 'admin') {
    return enter(who, undefined, () => ADMIN_DOWNLOADS);
  }
  const [setup, isNew] = OPEN_SETUP;
  const setupAt = asked.get(setup) === isNew ? newLmsSetup : undefined;
  const learning = learningAt(asked);
  if (!learning && !asked.has('id') && asked.get('to') === 'analytics') {
    return openAnalytics(who, id);
  }
  return learning
    ? enter(who, LEARNER_HOME, undefined, learning)
    : enter(who, wantedHome(Object.fromEntries(asked)), setupAt);
}

/**
 * Opens one of the account's own LMSs, by its id or by its company address. An address can come
 * from anywhere, as the company's own page can: it opens only an LMS the person belongs to.
 */
export async function GET(request: NextRequest): Promise<Response> {
  if (chosenElsewhere(request)) {
    return sendTo(MY_LMS_PATH);
  }
  const asked = request.nextUrl.searchParams;
  const [id, address] = [asked.get('id'), asked.get('address')];
  const mine = await readMyLms();
  if (!mine.ok) {
    const login = mine.failure.code === 'unauthenticated' && signInForDownload(asked);
    return login || sendTo(MY_LMS_PATH);
  }
  const lms = mine.data.items.find((one) => (id === null ? one.slug === address : one.id === id));
  if (!lms) {
    return sendTo(MY_LMS_PATH);
  }
  return openCompany(lms.id, asked);
}
