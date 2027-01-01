import { randomBytes, randomUUID } from 'node:crypto';
import {
  startFakeGoogle,
  startFakeMicrosoft,
  type FakeGoogle,
  type FakeMicrosoft,
} from '@open-lms/connectors/testing';
import {
  HAND_IN_FILE_LIMITS as LIMITS,
  HAND_IN_FILE_TOO_LARGE,
  ItemLaunchResponse,
  MyHandIns,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { ASSIGNMENT_ITEM, seedCourse, seedItem, seedModule } from '@open-lms/db/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { docx, pdf, PDF_TYPE, WORD_TYPE } from '../../lesson-files/__tests__/file-bytes.js';
import { secretBox } from '../../modules/connectors/secret-box.js';

const PATH = '/me/cloud-files';
const DOCUMENT = 'application/vnd.google-apps.document';
const NO_CONTENT = { kind: null, contentUrl: null, completionRule: null, hasModules: true };
const { connectorApps, connectorConnections, connectorSignIns } = schema;

const box = secretBox(randomBytes(32));
let w: World;
let google: FakeGoogle;
let microsoft: FakeMicrosoft;

beforeAll(async () => {
  const personal = { returnUrl: 'https://lms.example.test/connections/return', providers: [] };
  // Without a place for media: these files need none.
  w = await openWorld({ connectors: { box, personal } });
});
afterAll(() => w.close());

beforeEach(async () => {
  google = await startFakeGoogle();
  microsoft = await startFakeMicrosoft();
  google.picks.set('p1', { name: 'My/talk.pdf', bytes: pdf() });
  microsoft.items.set('ada', [
    { id: 'A!1', name: 'Plan.docx', mimeType: WORD_TYPE, bytes: docx() },
    { id: 'A!2', name: 'Huge.pdf', mimeType: PDF_TYPE, size: LIMITS.fileBytes + 1 },
  ]);
  await w.db.delete(connectorSignIns);
  await w.db.delete(connectorApps);
  await saveApp('google_drive', google.app);
  await saveApp('onedrive', microsoft.app);
  return async () => {
    // The last one first: each puts back the `fetch` it found.
    await microsoft.close();
    await google.close();
  };
});

async function saveApp(provider: string, app: { clientId: string; clientSecret: string }) {
  const organisationId = w.org;
  const sealed = box.seal(app.clientSecret, { organisationId, provider, use: 'app' });
  await w.db
    .insert(connectorApps)
    .values({ organisationId, provider, clientId: app.clientId, ...sealed });
}

/** Someone at an assignment that takes files. */
async function opened() {
  const who = await w.actor([]);
  const courseId = await seedCourse(w.db, w.org, NO_CONTENT);
  const module = await seedModule(w.db, { organisationId: w.org, courseId });
  const itemId = await seedItem(w.db, module, 0, { ...ASSIGNMENT_ITEM, handInWays: 'text,file' });
  await w.db.insert(schema.enrolments).values({ organisationId: w.org, userId: who.id, courseId });
  const launched = await who.call('post', `/me/courses/${courseId}/items/${itemId}/launch`);
  const { attempt } = ItemLaunchResponse.parse(launched.body);
  const mine = `/me/attempts/${attempt.attemptId}`;
  const copy = (body: object, as = who, id: string = randomUUID()) =>
    as.call('post', `${mine}/hand-in-files/${id}/copy`, body);
  const files = async () =>
    MyHandIns.parse((await who.call('get', `${mine}/hand-ins`)).body).files ?? [];
  return { who, copy, files };
}

async function ticketFor(as: Actor, fake: FakeGoogle | FakeMicrosoft, provider: string) {
  const started = await as.call('post', `${PATH}/${provider}/sign-in`);
  const { url } = started.body as { url: string };
  const res = await as.call('post', `${PATH}/open`, fake.approve(url, 'ada'));
  expect(res.status).toBe(200);
  return (res.body as { ticket: string }).ticket;
}
const whyOf = (res: { body: unknown }) => {
  const { error } = res.body as { error: { code: string; details?: { path: string }[] } };
  return error.details?.[0]?.path ?? error.code;
};

describe('a file of a drive for the work of a learner', () => {
  it('is offered from what the company has set up, to anyone who is signed in', async () => {
    const learner = await w.actor([]);
    expect((await learner.call('get', PATH)).body.items).toMatchObject([
      { provider: 'google_drive', listed: false },
      { provider: 'onedrive', listed: true },
    ]);
    const stranger = await w.actor([], w.otherOrg);
    expect((await stranger.call('get', PATH)).body.items).toEqual([]);
    expect((await stranger.call('post', `${PATH}/onedrive/sign-in`)).status).toBe(404);
  });

  it('is kept as an upload of it would be, and nothing of the sign-in stays', async () => {
    const { who, copy } = await opened();
    const ticket = await ticketFor(who, google, 'google_drive');
    const res = await copy({ ticket, fileId: 'p1' });
    expect(res.status).toBe(200);
    expect(MyHandIns.parse(res.body).files).toMatchObject([
      { name: 'My-talk.pdf', type: PDF_TYPE, size: pdf().length },
    ]);
    expect(await w.db.$count(connectorSignIns)).toBe(0);
    expect(await w.db.$count(connectorConnections)).toBe(0);
    expect(whyOf(await copy({ ticket, fileId: 'p1' }))).toBe('sign_in_over');
    const seen = JSON.stringify(w.logLines());
    expect(seen).not.toContain('read-ada');
    expect(seen).not.toContain(ticket);
  });

  it('can be a document of Google’s own, as a PDF', async () => {
    const { who, copy } = await opened();
    google.picks.set('doc', { name: 'My notes', bytes: pdf(), size: 1, mimeType: DOCUMENT });
    const ticket = await ticketFor(who, google, 'google_drive');
    const res = await copy({ ticket, fileId: 'doc' });
    expect(MyHandIns.parse(res.body).files).toMatchObject([
      { name: 'My notes.pdf', type: PDF_TYPE },
    ]);
  });

  it.each([
    ['script', { name: 'a.pdf', bytes: Buffer.from('<script>') }, 'unsupported_file'],
    ['large', { name: 'a.pdf', bytes: pdf(), size: LIMITS.fileBytes + 1 }, HAND_IN_FILE_TOO_LARGE],
    [
      'large-doc',
      { name: 'a', bytes: Buffer.alloc(LIMITS.fileBytes + 1), mimeType: DOCUMENT },
      HAND_IN_FILE_TOO_LARGE,
    ],
    ['short', { name: 'a.pdf', bytes: pdf(), size: pdf().length + 5 }, 'provider_unavailable'],
    ['trashed', { name: 'a.pdf', bytes: pdf(), trashed: true }, 'file_not_there'],
  ])('is refused when it is %s, and nothing is kept', async (id, pick, why) => {
    const { who, copy, files } = await opened();
    google.picks.set(id, pick);
    const ticket = await ticketFor(who, google, 'google_drive');
    expect(whyOf(await copy({ ticket, fileId: id }))).toBe(why);
    expect(await files()).toEqual([]);
    expect(await w.db.$count(connectorSignIns)).toBe(0);
  });

  it('says so when its owner lets nobody copy it', async () => {
    const { who, copy } = await opened();
    google.picks.set('doc', { name: 'Closed', bytes: pdf(), mimeType: DOCUMENT });
    google.closed = (pathname) => pathname.endsWith('/export');
    const ticket = await ticketFor(who, google, 'google_drive');
    expect(whyOf(await copy({ ticket, fileId: 'doc' }))).toBe('file_not_there');
  });

  it('is one copy for each pick, also when two are asked for at once', async () => {
    const { who, copy, files } = await opened();
    const ticket = await ticketFor(who, google, 'google_drive');
    const both = await Promise.all([1, 2].map(() => copy({ ticket, fileId: 'p1' })));
    expect(both.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await files()).toHaveLength(1);
  });

  it('is forgotten when the person leaves it', async () => {
    const { who, copy } = await opened();
    const ticket = await ticketFor(who, google, 'google_drive');
    expect((await who.call('post', `${PATH}/close`, { ticket })).status).toBe(204);
    expect(await w.db.$count(connectorSignIns)).toBe(0);
    expect(whyOf(await copy({ ticket, fileId: 'p1' }))).toBe('sign_in_over');
  });

  it('is one of five at most', async () => {
    const { who, copy, files } = await opened();
    for (let i = 0; i < LIMITS.files; i += 1) {
      const ticket = await ticketFor(who, google, 'google_drive');
      expect((await copy({ ticket, fileId: 'p1' })).status).toBe(200);
    }
    const ticket = await ticketFor(who, google, 'google_drive');
    expect((await copy({ ticket, fileId: 'p1' })).status).toBe(409);
    expect(await files()).toHaveLength(LIMITS.files);
  });

  it('is for the one who signed in, and for work of their own', async () => {
    const [mine, theirs] = [await opened(), await opened()];
    const ticket = await ticketFor(mine.who, google, 'google_drive');
    const picked = { ticket, fileId: 'p1' };
    expect(whyOf(await theirs.copy(picked))).toBe('sign_in_over');
    expect((await theirs.copy(picked, mine.who)).status).toBe(404);
    expect(await theirs.files()).toEqual([]);
  });

  it('is picked from a list in OneDrive, which says what is too large', async () => {
    const { who, copy } = await opened();
    const ticket = await ticketFor(who, microsoft, 'onedrive');
    const list = await who.call('post', `${PATH}/list`, { ticket });
    expect(list.body.items).toMatchObject([
      { name: 'Plan.docx', fits: true },
      { name: 'Huge.pdf', fits: false },
    ]);
    const res = await copy({ ticket, fileId: 'A!1' });
    expect(MyHandIns.parse(res.body).files).toMatchObject([{ name: 'Plan.docx', type: WORD_TYPE }]);
  });
});
