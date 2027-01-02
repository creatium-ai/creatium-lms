import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { allAiKeys } from '../ai-provider.js';
import { allCreatiumKeys } from '../creatium.js';
import { CompanyClosedError } from '../company-access.js';
import { allMeetingServers } from '../meeting-server.js';
import { companyShown, showDesktopApp } from '../desktop-app.js';
import { claimDueConnection, removeEndedConnections, saveSync } from '../connectors/index.js';
import { setPublished } from '../courses/authoring.js';
import { findCmi5File, findCmi5Session } from '../courses/cmi5/session.js';
import { launchCourse } from '../courses/launch.js';
import { findScormFile, findScormSession } from '../courses/scorm/session.js';
import {
  findLtiAccess,
  grantLtiAccessToken,
  findLtiToolByClientId,
  findPendingLtiLaunch,
  spendLtiAuth,
} from '../lti/index.js';
import {
  aiProviderKeys,
  connectorConnections,
  creatiumKeys,
  meetingServers,
  organisations,
} from '../schema.js';
import { grantPlayback, mediaFor } from '../videos/playback.js';
import { launchCmi5, seedCmi5Package } from './cmi5-seeds.js';
import { seedEnrolment, unnamed } from './course-seeds.js';
import { digest, secret, seedLtiLearner, startedLaunch, toolRow } from './lti-seeds.js';
import { launchScorm, seedScormPackage } from './scorm-seeds.js';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from './test-db.js';
import { seedFileEnrolment } from './video-seeds.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

const close = (id: string) =>
  t.db.update(organisations).set({ closedAt: new Date() }).where(eq(organisations.id, id));

it('keeps desktop visibility fixed after closure', async () => {
  const id = await seedOrganisation(t.db);
  await showDesktopApp(t.db, unnamed(id), true);
  await close(id);
  await expect(showDesktopApp(t.db, unnamed(id), false)).rejects.toThrow(CompanyClosedError);
  expect((await companyShown(t.db, id)).desktopApp).toBe(true);
});

async function liveContent(org: string) {
  const { db } = t;
  const empty = { kind: null, contentUrl: null, completionRule: null, published: false };
  const first = await seedEnrolment(db, org, empty);
  await seedCmi5Package(db, org, first.courseId);
  await setPublished(db, unnamed(org), first.courseId, true);
  const cmi5 = await launchCmi5(db, first);
  const second = await seedEnrolment(db, org, empty);
  await seedScormPackage(db, org, second.courseId);
  await setPublished(db, unnamed(org), second.courseId, true);
  const scorm = await launchScorm(db, second);
  const video = await seedFileEnrolment(db, org);
  const launched = await launchCourse(db, video);
  if (launched.status !== 'launched') {
    throw new Error(launched.status);
  }
  const grant = await grantPlayback(db, {
    ...video,
    attemptId: launched.attempt.id,
    launchId: launched.launchId,
  });
  if (grant.status !== 'granted') {
    throw new Error(grant.status);
  }
  return async () => [
    !!(await findCmi5Session(db, cmi5.grantId)),
    !!(await findCmi5File(db, cmi5, 'index.html')),
    (await findScormSession(db, scorm)).status === 'open',
    !!(await findScormFile(db, scorm, 'index.html')),
    !!(await mediaFor(db, grant.token)),
  ];
}

it('withdraws active xAPI, cmi5, SCORM and video links for just one company', async () => {
  const org = await seedOrganisation(t.db);
  const one = await liveContent(org);
  const two = await liveContent(await seedOrganisation(t.db));
  expect(await one()).toEqual([true, true, true, true, true]);
  await close(org);
  expect(await one()).toEqual([false, false, false, false, false]);
  expect(await two()).toEqual([true, true, true, true, true]);
});

it('denies a pending LTI launch, client assertion and already issued token while closed', async () => {
  const { db } = t;
  for (const closed of [true, false]) {
    const organisationId = await seedOrganisation(db);
    const learner = await seedLtiLearner(db, organisationId);
    const launch = await startedLaunch(db, learner);
    const tool = await toolRow(db, learner.toolId);
    const grant = () => ({
      organisationId,
      toolId: tool.id,
      key: tool,
      tokenHash: digest(secret()),
      scopes: [],
      jti: crypto.randomUUID(),
      assertionExpiresAt: new Date(Date.now() + 60_000),
    });
    const before = grant();
    expect((await grantLtiAccessToken(db, before)).status).toBe('issued');
    if (closed) {
      await close(organisationId);
    }
    expect(!!(await findLtiToolByClientId(db, tool.clientId))).toBe(!closed);
    expect(!!(await findPendingLtiLaunch(db, launch.launchId))).toBe(!closed);
    expect(
      !!(await spendLtiAuth(db, launch.launchId, digest(launch.bind), tool.redirectUris[0])),
    ).toBe(!closed);
    expect(!!(await findLtiAccess(db, before.tokenHash))).toBe(!closed);
    expect((await grantLtiAccessToken(db, grant())).status === 'issued').toBe(!closed);
  }
});

it('skips connector work and key rotation, including the result of a sync already running', async () => {
  const { db } = t;
  const first = await seedOrganisation(db);
  const second = await seedOrganisation(db);
  for (const organisationId of [first, second]) {
    const row = { organisationId, sealedWith: 'test', sealedKey: 'test' };
    const userId = await seedPerson(db, organisationId, {
      status: 'deactivated',
      deactivatedAt: new Date(),
    });
    await db.insert(connectorConnections).values([
      { ...row, provider: 'files' },
      { ...row, provider: 'files', userId },
    ]);
    await db
      .insert(aiProviderKeys)
      .values({ ...row, provider: 'google', lastFour: 'test', inUse: false, model: 'test' });
    await db.insert(creatiumKeys).values({ ...row, lastFour: 'test' });
    await db
      .insert(meetingServers)
      .values({ ...row, provider: 'bigbluebutton', address: 'https://meet.example.test' });
  }
  const running = await claimDueConnection(db);
  expect(running?.organisationId).toBe(first);
  await db
    .insert(connectorConnections)
    .values({ organisationId: first, provider: 'calendar', sealedWith: 'test', sealedKey: 'test' });
  await close(first);
  expect(await saveSync(db, running!, [])).toBe(false);
  expect((await removeEndedConnections(db)).map((r) => r.organisationId)).toEqual([second]);
  expect((await allAiKeys(db)).map((r) => r.organisationId)).toEqual([second]);
  expect((await allCreatiumKeys(db)).map((r) => r.organisationId)).toEqual([second]);
  expect((await allMeetingServers(db)).map((r) => r.organisationId)).toEqual([second]);
  expect((await claimDueConnection(db))?.organisationId).toBe(second);
  expect(await claimDueConnection(db)).toBeUndefined();
});
