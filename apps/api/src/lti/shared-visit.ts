import {
  type FinishLtiVisit,
  type LtiVisit,
  type LtiVisitStarted,
  type StartLtiVisit,
} from '@open-lms/contracts';
import {
  findOpenSharedCourse,
  openLtiVisit,
  requireNoMoveFinishing,
  spendLtiVisit,
  startLtiVisit,
  type OpenSharedCourse,
} from '@open-lms/db';
import { lti } from '@open-lms/standards';
import { ApiError, codeOf } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { type LtiContext } from './context.js';
import { hashOf, newSecret } from './http.js';
import { newVisitToken } from './visitor.js';

/** Our address is what the other LMS is told, so it is never taken from a request. */
export function knownOrigin(webOrigin: string | undefined): string {
  if (webOrigin === undefined) {
    throw new ApiError('conflict', 'This install has not been told its web address (LMS_WEB_URL)');
  }
  return webOrigin;
}

/** Where the other LMS sends people, on the web app's own domain so that it can sign them in. */
export const sharedAddress = (
  webOrigin: string,
  sharedId: string,
  step: 'login' | 'launch',
): string => `${webOrigin}/auth/lti/${sharedId}/${step}`;

/** What a way in needs besides what was sent. */
export interface VisitSetup {
  lti: LtiContext;
  webOrigin: string;
  sharedId: string;
  log: Log;
}

// Whoever calls has not signed in. They hear little, and the log says which of the reasons it was.
function turnedAway({ log, sharedId }: VisitSetup, reason: string): ApiError {
  log({ level: 'warn', msg: 'visit from another LMS refused', sharedId, reason });
  return new ApiError('validation_failed', 'This did not come from the LMS that is set up here');
}

async function openCourse({ lti: { db }, sharedId }: VisitSetup): Promise<OpenSharedCourse> {
  const shared = await findOpenSharedCourse(db(), sharedId);
  if (!shared) {
    throw new ApiError('not_found', 'There is no such course to open from another LMS');
  }
  return shared;
}

/** What a login request may leave out is checked when it is there. The answer has all of it. */
function isTheOther(sent: StartLtiVisit, shared: OpenSharedCourse): boolean {
  const { clientId = shared.clientId, deploymentId = shared.deploymentId } = sent;
  return (
    sent.issuer === shared.issuer &&
    clientId === shared.clientId &&
    deploymentId === shared.deploymentId
  );
}

/** Begins: the browser goes to the other LMS with a state and nonce that work once. */
export async function beginVisit(setup: VisitSetup, sent: StartLtiVisit): Promise<LtiVisitStarted> {
  const shared = await openCourse(setup);
  if (!isTheOther(sent, shared)) {
    throw turnedAway(setup, 'other_lms');
  }
  const [state, nonce, browserKey] = [newSecret(), newSecret(), newSecret()];
  await startLtiVisit(setup.lti.db(), shared, {
    stateHash: hashOf(state),
    nonceHash: hashOf(nonce),
    browserHash: hashOf(browserKey),
  });
  const location = lti.signInRequestUrl({
    authenticationUrl: shared.authenticationUrl,
    clientId: shared.clientId,
    redirectUri: sharedAddress(setup.webOrigin, shared.id, 'launch'),
    loginHint: sent.loginHint,
    messageHint: sent.messageHint,
    state,
    nonce,
  });
  return { location, browserKey };
}

/** Checks the signed answer against everything the admin saved, with the keys of that LMS only. */
async function visitIn(setup: VisitSetup, shared: OpenSharedCourse, idToken: string) {
  const { lti: context, webOrigin, log } = setup;
  try {
    return await lti.verifyVisit(idToken, {
      issuer: shared.issuer,
      clientId: shared.clientId,
      deploymentId: shared.deploymentId,
      targetLinkUri: sharedAddress(webOrigin, shared.id, 'launch'),
      keys: context.toolKeys({ id: shared.id, jwksUrl: shared.jwksUrl, publicJwk: null }),
      now: new Date(),
    });
  } catch (error) {
    const about = { sharedId: shared.id, reason: codeOf(error) };
    log({ level: 'warn', msg: 'keys of the other LMS unavailable', ...about });
    throw new ApiError('lti_unavailable', 'The other LMS does not answer. Try again in a minute.');
  }
}

/** A score carries a token, so it never goes to an address anyone on the way can read. */
const scoreAddress = (address: string | undefined, { settings }: LtiContext) =>
  settings.allowHttpTools || address?.startsWith('https:') ? address : undefined;

const REFUSED = {
  deactivated: () => new ApiError('deactivated', 'This account is deactivated'),
  gone: () => new ApiError('not_found', 'This course was changed. Open it again.'),
};

/** Ends: who the other LMS says it is gets their account here, and the one course. */
export async function endVisit(setup: VisitSetup, sent: FinishLtiVisit): Promise<LtiVisit> {
  const db = setup.lti.db();
  const shared = await openCourse(setup);
  await requireNoMoveFinishing(db, shared.organisationId);
  // Used up first, so that an answer that is refused below can't be tried again.
  const spent = await spendLtiVisit(db, shared.id, {
    stateHash: hashOf(sent.state),
    browserHash: hashOf(sent.browserKey),
  });
  if (!spent) {
    throw turnedAway(setup, 'state');
  }
  const answer = await visitIn(setup, shared, sent.idToken);
  if (!answer.ok) {
    throw turnedAway(setup, answer.reason);
  }
  const { nonce, subject, name, lineItem } = answer.visit;
  if (hashOf(nonce) !== spent.nonceHash) {
    throw turnedAway(setup, 'nonce');
  }
  const token = newVisitToken();
  const outcome = await openLtiVisit(db, shared, spent.id, {
    from: {
      issuer: shared.issuer,
      subject,
      name,
      lineItem: scoreAddress(lineItem, setup.lti),
    },
    tokenHash: hashOf(token),
  });
  if (outcome !== 'open') {
    throw REFUSED[outcome]();
  }
  setup.log({ level: 'info', msg: 'visit from another LMS opened', sharedId: shared.id });
  return { token, courseId: shared.courseId };
}
