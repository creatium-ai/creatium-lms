import type { NextRequest } from 'next/server';
import { LEARNER_HOME, coursePath, itemPath } from '../../../(learner)/_ui/routes';
import { readMyLms } from '../../../_api/my-lms';
import { sendTo } from '../../../_auth/answers';
import { wantedHome } from '../../../_lms/after-sign-in';
import { enter, whoIn } from '../../../_lms/enter';
import { MY_LMS_PATH, OPEN_SETUP } from '../../../_lms/paths';
import { newLmsSetup } from '../../../admin/setup/steps';

/** Our own lists open an LMS by its id. A link on another site must not choose for the person. */
const chosenElsewhere = (request: NextRequest): boolean =>
  request.nextUrl.searchParams.has('id') && request.headers.get('sec-fetch-site') === 'cross-site';

/** The course a link names, or the item in it. */
const learningAt = (asked: URLSearchParams): string | null => {
  if (asked.get('desktop') === '1') {
    return '/settings/desktop';
  }
  const [course, item] = ['course', 'item'].map((name) =>
    encodeURIComponent(asked.get(name) ?? ''),
  );
  if (!course) {
    return null;
  }
  return item ? itemPath(course, item) : coursePath(course);
};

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
  const [setup, isNew] = OPEN_SETUP;
  const setupAt = asked.get(setup) === isNew ? newLmsSetup : undefined;
  const mine = await readMyLms();
  const lms =
    mine.ok && mine.data.items.find((one) => (id === null ? one.slug === address : one.id === id));
  if (!lms) {
    return sendTo(MY_LMS_PATH);
  }
  const who = await whoIn({ open: lms.id });
  if (asked.get('desktop') === 'admin') {
    return enter(who, undefined, () => '/admin/settings/general/desktop');
  }
  const learning = learningAt(asked);
  return learning
    ? enter(who, LEARNER_HOME, undefined, learning)
    : enter(who, wantedHome(Object.fromEntries(asked)), setupAt);
}
