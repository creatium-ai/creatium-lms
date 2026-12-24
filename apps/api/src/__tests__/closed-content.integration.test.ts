import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { LaunchResponse } from '@open-lms/contracts';
import { grantPlayback, launchCourse, schema } from '@open-lms/db';
import {
  openTestDb,
  type OpenTestDb,
  seedCourse,
  seedFileEnrolment,
  seedLtiLearner,
  seedOrganisation,
  startedLaunch,
} from '@open-lms/db/testing';
import { lti } from '@open-lms/standards';
import { createApp } from '../app.js';
import { cmi5Zip } from '../cmi5/__tests__/cmi5-world.js';
import { hashOf, newSecret } from '../lti/http.js';
import { packageZip, SETTINGS } from '../scorm/__tests__/player-world.js';
import { createContentApp } from '../scorm/content/app.js';
import { memoryMediaStore } from '../storage/memory-multipart.js';
import { localRequest } from './local-request.js';
import { ltiOptions } from './lti-tool.js';
import { seedPrincipal } from './people.js';
import { signedInAs } from './test-app.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

async function company() {
  const { db } = t;
  const organisationId = await seedOrganisation(db);
  const principal = await seedPrincipal(t, organisationId, 'admin');
  const media = memoryMediaStore();
  const scorm = { store: media, settings: SETTINGS };
  const app = createApp({
    db,
    authenticate: signedInAs(principal),
    media,
    scorm,
    lti: ltiOptions(),
  });
  const content = createContentApp({
    db,
    ...scorm,
    player: { path: '/player.js', source: '' },
    log: () => {},
  });
  const close = () =>
    db
      .update(schema.organisations)
      .set({ closedAt: new Date() })
      .where(eq(schema.organisations.id, organisationId));
  return { app, content, organisationId, principal, close };
}

type Company = Awaited<ReturnType<typeof company>>;

async function launch({ app, principal, organisationId }: Company, kind: 'scorm' | 'cmi5') {
  const { db } = t;
  const courseId = await seedCourse(db, organisationId, { published: false });
  const path = '/courses/' + courseId;
  const bytes = kind === 'scorm' ? packageZip() : cmi5Zip();
  const uploaded = await localRequest(app, 'put', path + '/' + kind + '-package', bytes, {
    'content-type': 'application/zip',
  });
  expect(uploaded.status).toBe(201);
  await localRequest(app, 'post', path + '/publish');
  await db.insert(schema.enrolments).values({ organisationId, userId: principal.id, courseId });
  const launched = await localRequest(app, 'post', '/me' + path + '/launch');
  return LaunchResponse.parse(launched.body);
}

it('withdraws the SCORM page, files and session on the next request', async () => {
  for (const closed of [true, false]) {
    const org = await company();
    const path = new URL((await launch(org, 'scorm')).scorm!.playerUrl).pathname;
    const lesson = () => localRequest(org.content, 'head', path + 'f/index.html');
    expect((await lesson()).headers['cache-control']).toBe('no-store');
    if (closed) {
      await org.close();
    }
    const status = closed ? 404 : 200;
    expect((await localRequest(org.content, 'get', path)).status).toBe(status);
    expect((await lesson()).status).toBe(status);
    expect((await localRequest(org.content, 'post', path + 'session')).status).toBe(status);
  }
});

it('refuses the existing cmi5 file link and xAPI credential of the closed company', async () => {
  for (const closed of [true, false]) {
    const org = await company();
    const url = new URL((await launch(org, 'cmi5')).cmi5!.launchUrl);
    const fetch = new URL(url.searchParams.get('fetch')!);
    const result = await localRequest(org.content, 'post', fetch.pathname);
    const token = (result.body as Record<string, string>)['auth-token'];
    const query = new URLSearchParams({ agent: url.searchParams.get('actor')! });
    if (closed) {
      await org.close();
    }
    const profile = await localRequest(
      org.content,
      'get',
      '/xapi/agents/profile?' + query,
      undefined,
      {
        authorization: 'Basic ' + token,
        'x-experience-api-version': '1.0.3',
      },
    );
    expect(profile.status).toBe(closed ? 401 : 200);
    expect((await localRequest(org.content, 'head', url.pathname)).status).toBe(closed ? 404 : 200);
  }
});

it('refuses an issued LTI grade service token when its company closes', async () => {
  const { db } = t;
  for (const closed of [true, false]) {
    const org = await company();
    const learner = await seedLtiLearner(db, org.organisationId);
    await startedLaunch(db, learner);
    const token = newSecret();
    await db.insert(schema.ltiAccessTokens).values({
      organisationId: org.organisationId,
      toolId: learner.toolId,
      tokenHash: hashOf(token),
      scopes: [lti.AGS_SCOPES.lineItemReadOnly],
      expiresAt: new Date(Date.now() + 60000),
    });
    if (closed) {
      await org.close();
    }
    const path = '/lti/contexts/' + learner.courseId + '/line-items';
    const answer = await localRequest(org.app, 'get', path, undefined, {
      authorization: 'Bearer ' + token,
    });
    expect(answer.status).toBe(closed ? 401 : 200);
  }
});

it('refuses an existing video address only for the closed company', async () => {
  const { db } = t;
  for (const closed of [true, false]) {
    const org = await company();
    const video = await seedFileEnrolment(db, org.organisationId);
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
    if (closed) {
      await org.close();
    }
    const media = await localRequest(org.app, 'head', '/media/videos/' + grant.token);
    expect(media.status).toBe(closed ? 403 : 200);
  }
});
