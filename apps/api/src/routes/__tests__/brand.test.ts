import { jpeg, png, webp } from '../../website-brand/__tests__/pictures.js';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PICTURE_MAX_BYTES,
  Brand,
  BrandPicture,
  ErrorBody,
  LEARNER_THEMES,
  PICTURE_TYPES,
  UNNAMED_ORGANISATION,
} from '@open-lms/contracts';
import { SAMPLE_ORGANISATION_ID, schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { type Principal } from '../../auth/principal.js';
import { plainPicture } from '../../__tests__/fake-openai.js';
import { auditAbout, seedPrincipal } from '../../__tests__/people.js';
import { signedInAs, testApp } from '../../__tests__/test-app.js';
import { registerBrandRoutes } from '../brand.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9]);
const WEBP = Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1');
const bodyOf = (bytes: Buffer, contentType = 'image/png') => ({
  contentType,
  data: bytes.toString('base64'),
});
const NO_PICTURE = {
  name: null,
  look: null,
  logo: null,
  background: null,
  signIn: null,
  icon: null,
  adminHome: null,
  theme: null,
};
const LOOK = {
  mainColor: '#7A1F2B',
  accentColor: '#C2410C',
};

let t: OpenTestDb;
let org: string;
let otherOrg: string;
let admin: Principal;
let learner: Principal;
let otherAdmin: Principal;

const as = (principal: Principal) =>
  request(testApp((api) => registerBrandRoutes(api, () => t.db), signedInAs(principal)).app);
const put = (principal: Principal, body: object) =>
  as(principal).put('/admin/brand/background').send(body);
const remove = (principal: Principal) => as(principal).delete('/admin/brand/background');
const brandOf = async (principal: Principal) =>
  Brand.parse((await as(principal).get('/me/brand')).body);
const pictureOf = (principal: Principal) => as(principal).get('/me/brand/background');

const call = (id: string, name: string) =>
  t.db.update(schema.organisations).set({ name }).where(eq(schema.organisations.id, id));

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  otherOrg = await seedOrganisation(t.db);
  admin = await seedPrincipal(t, org, 'admin');
  learner = await seedPrincipal(t, org);
  otherAdmin = await seedPrincipal(t, otherOrg, 'admin');
  await call(org, UNNAMED_ORGANISATION);
  await call(otherOrg, UNNAMED_ORGANISATION);
});
afterAll(() => t.close());

describe('the name of the company', () => {
  it('is told to its own people once somebody has chosen it', async () => {
    expect((await brandOf(learner)).name).toBeNull();
    await call(org, 'Maple Works');
    expect((await brandOf(learner)).name).toBe('Maple Works');
    expect((await brandOf(otherAdmin)).name).toBeNull();
    await call(org, UNNAMED_ORGANISATION);
  });

  it('is not told while an install from before still has its first name, in British spelling', async () => {
    await call(org, 'My organisation');
    expect((await brandOf(learner)).name).toBeNull();
    await call(org, UNNAMED_ORGANISATION);
  });

  it('is not that of the sample data', async () => {
    const { organisations } = schema;
    await t.db.insert(organisations).values({ id: SAMPLE_ORGANISATION_ID, name: 'Sample' });
    const someone = await seedPrincipal(t, SAMPLE_ORGANISATION_ID);
    expect((await brandOf(someone)).name).toBeNull();
  });
});

describe('the picture behind the learner screens', () => {
  it('is the theme’s own until an admin sets one', async () => {
    expect(await brandOf(learner)).toEqual(NO_PICTURE);
    expect((await pictureOf(learner)).status).toBe(404);
  });

  it('is read back by a learner exactly as the admin sent it', async () => {
    expect((await put(admin, bodyOf(PNG))).status).toBe(200);
    const brand = await brandOf(learner);
    const picture = BrandPicture.parse((await pictureOf(learner)).body);
    expect(picture).toEqual({ version: brand.background?.version, ...bodyOf(PNG) });
  });

  it('gets a new version each time it is replaced', async () => {
    const before = await brandOf(learner);
    await put(admin, bodyOf(WEBP, 'image/webp'));
    const after = await brandOf(learner);
    expect(after.background?.version).toBeDefined();
    expect(after).not.toEqual(before);
  });

  it('belongs to one organisation: another sees and changes only its own', async () => {
    const before = await brandOf(learner);
    expect(await brandOf(otherAdmin)).toEqual(NO_PICTURE);
    await put(otherAdmin, bodyOf(JPEG, 'image/jpeg'));
    await remove(otherAdmin);
    expect(await brandOf(learner)).toEqual(before);
  });

  it('goes back to the theme’s own when removed, and removing twice is fine', async () => {
    expect((await remove(admin)).body).toEqual(NO_PICTURE);
    expect((await remove(admin)).status).toBe(200);
    expect(await brandOf(learner)).toEqual(NO_PICTURE);
  });

  it('records who changed and removed it, and nothing for a removal that did nothing', async () => {
    const recorded = await auditAbout(t, org);
    expect(recorded.map(({ action, actorId }) => ({ action, actorId }))).toEqual([
      { action: 'brand.background_changed', actorId: admin.id },
      { action: 'brand.background_changed', actorId: admin.id },
      { action: 'brand.background_removed', actorId: admin.id },
    ]);
  });
});

describe('the logo', () => {
  it('is kept apart from the background', async () => {
    await as(admin).put('/admin/brand/logo').send(bodyOf(PNG));
    const brand = await brandOf(learner);
    expect(brand).toMatchObject({ background: null, logo: { version: expect.any(String) } });
    const picture = BrandPicture.parse((await as(learner).get('/me/brand/logo')).body);
    expect(picture.data).toBe(PNG.toString('base64'));
    expect((await as(admin).delete('/admin/brand/logo')).body).toEqual(NO_PICTURE);
  });

  it('is refused from a learner', async () => {
    expect((await as(learner).put('/admin/brand/logo').send(bodyOf(PNG))).status).toBe(403);
    expect((await as(learner).delete('/admin/brand/logo')).status).toBe(403);
  });
});

describe.each([
  ['icon', 'icon', 'icon'],
  ['sign-in', 'signIn', 'sign_in_picture'],
  ['admin-home', 'adminHome', 'admin_home_picture'],
] as const)('the %s picture', (part, field, recorded) => {
  const path = `/admin/brand/${part}`;
  const create = field === 'icon' ? path + '?version=none' : path;
  const read = (principal: Principal) => as(principal).get(`/me/brand/${part}`);

  it('is set, read back with a new version, and taken away again', async () => {
    const actions = async () => (await auditAbout(t, org)).map(({ action }) => action);
    const before = await actions();
    expect((await read(admin)).status).toBe(404);
    const initial = bodyOf(await plainPicture(256, 256));
    const next = bodyOf(
      await sharp(await plainPicture(32, 32))
        .webp()
        .toBuffer(),
      'image/webp',
    );
    const versioned = (brand: Brand) =>
      field === 'icon' ? `${path}?version=${brand.icon!.version}` : path;
    const first = Brand.parse((await as(admin).put(create).send(initial)).body);
    const second = Brand.parse((await as(admin).put(versioned(first)).send(next)).body);
    expect(second[field]?.version).not.toBe(first[field]?.version);
    expect(second).toEqual({ ...NO_PICTURE, [field]: second[field] });
    expect(BrandPicture.parse((await read(learner)).body)).toEqual({
      ...next,
      version: second[field]?.version,
    });
    expect((await as(otherAdmin).get(`/me/brand/${part}`)).status).toBe(404);
    expect((await as(otherAdmin).delete(create)).body).toEqual(NO_PICTURE);
    expect((await brandOf(learner))[field]).toEqual(second[field]);
    expect((await as(admin).delete(versioned(second))).body).toEqual(NO_PICTURE);
    expect((await actions()).slice(before.length)).toEqual([
      `brand.${recorded}_changed`,
      `brand.${recorded}_changed`,
      `brand.${recorded}_removed`,
    ]);
  });

  it('is refused from a learner, of a wrong type and when too large', async () => {
    expect((await as(learner).put(path).send(bodyOf(PNG))).status).toBe(403);
    expect((await as(learner).delete(path)).status).toBe(403);
    const large = Buffer.concat([PNG, Buffer.alloc(PICTURE_MAX_BYTES)]);
    for (const body of [
      bodyOf(JPEG),
      bodyOf(Buffer.from('<svg/>'), 'image/svg+xml'),
      bodyOf(large),
    ]) {
      expect((await as(admin).put(path).send(body)).status).toBe(400);
    }
    expect((await brandOf(admin))[field]).toBeNull();
  });
});

it.each([
  [257, 257],
  [64, 32],
  [0, 0],
])('refuses a %i by %i tab icon', async (width, height) => {
  await as(admin)
    .put('/admin/brand/icon')
    .send(bodyOf(width ? await plainPicture(width, height) : png(width, height)))
    .expect(400);
});

it('rejects stale icon writes without recording a change or restoring a reset icon', async () => {
  const path = '/admin/brand/v2/icon';
  const secondAdmin = await seedPrincipal(t, org, 'admin');
  const picture = bodyOf(await plainPicture(32, 32));
  const first = Brand.parse(
    (await as(admin).put(path).query({ version: 'none' }).send(picture).expect(200)).body,
  );
  const stale = `${path}?version=${first.icon!.version}`;
  const next = Brand.parse((await as(secondAdmin).put(stale).send(picture).expect(200)).body);
  const recorded = await auditAbout(t, org);
  for (const reply of [await as(admin).put(stale).send(picture), await as(admin).delete(stale)]) {
    expect(reply.status).toBe(409);
    expect(ErrorBody.parse(reply.body).error).toMatchObject({
      code: 'conflict',
      message: expect.stringContaining('Reload'),
    });
  }
  expect((await brandOf(learner)).icon).toEqual(next.icon);
  expect(await auditAbout(t, org)).toEqual(recorded);
  await as(secondAdmin).delete(path).query(next.icon!).expect(200);
  await as(admin).put(stale).send(picture).expect(409);
  await as(admin).delete(stale).expect(409);
  const afterReset = await auditAbout(t, org);
  for (const url of [path, '/admin/brand/icon']) {
    const reply = await as(admin).put(url).send(picture).expect(409);
    expect(ErrorBody.parse(reply.body).error.message).toContain('Reload');
    await as(admin).delete(url).expect(409);
  }
  expect(await auditAbout(t, org)).toEqual(afterReset);
  expect((await brandOf(learner)).icon).toBeNull();
});

it('explains how older callers can replace or reset an existing icon safely', async () => {
  const company = await seedOrganisation(t.db);
  const owner = await seedPrincipal(t, company, 'admin');
  const path = '/admin/brand/icon';
  const picture = bodyOf(
    await sharp(await plainPicture(32, 32))
      .jpeg()
      .toBuffer(),
    'image/jpeg',
  );
  const { icon } = Brand.parse(
    (await as(owner).put(path).query({ version: 'none' }).send(picture).expect(200)).body,
  );
  const before = await auditAbout(t, company);
  for (const reply of [await as(owner).put(path).send(picture), await as(owner).delete(path)]) {
    expect(reply.status).toBe(409);
    expect(ErrorBody.parse(reply.body).error).toMatchObject({
      code: 'conflict',
      message: expect.stringMatching(/requires its version.*GET \/me\/brand/),
      details: [{ path: 'query.version' }],
    });
  }
  await as(owner).put(path).query({ version: 'none' }).send(picture).expect(409);
  await as(owner).put(path).query({ version: 'invalid' }).send(picture).expect(400);
  await as(owner).delete(path).query({ version: '' }).expect(400);
  expect((await brandOf(owner)).icon).toEqual(icon);
  expect(await auditAbout(t, company)).toEqual(before);
});

it('keeps a working icon when a square replacement has no decodable pixels', async () => {
  const owner = await seedPrincipal(t, await seedOrganisation(t.db), 'admin');
  const path = '/admin/brand/icon';
  const bytes = await plainPicture(32, 32);
  const picture = bodyOf(bytes);
  const { icon } = Brand.parse(
    (await as(owner).put(path).query({ version: 'none' }).send(picture).expect(200)).body,
  );
  const truncated = bytes.subarray(0, bytes.indexOf('IDAT') + 5);
  for (const bad of [
    bodyOf(truncated),
    bodyOf(png(32, 32)),
    bodyOf(jpeg(32, 32), 'image/jpeg'),
    bodyOf(webp(32, 32), 'image/webp'),
  ]) {
    const reply = await as(owner).put(path).query(icon!).send(bad).expect(400);
    expect(ErrorBody.parse(reply.body).error).toMatchObject({
      code: 'validation_failed',
      details: [{ path: 'body.data' }],
    });
  }
  expect((await as(owner).get('/me/brand/icon')).body).toEqual({ ...picture, ...icon });
});

const brandChanges = async (id: string) =>
  (await auditAbout(t, id)).map(({ action, actorId, details }) => ({ action, actorId, details }));

describe('the colors', () => {
  const putLook = (principal: Principal, body: object) =>
    as(principal).put('/admin/brand/look').send(body);

  it('refuses the whole pair when another admin changes a color after the last read', async () => {
    const id = await seedOrganisation(t.db);
    const first = await seedPrincipal(t, id, 'admin');
    const second = await seedPrincipal(t, id, 'admin');
    const viewer = await seedPrincipal(t, id);
    await putLook(first, LOOK).expect(200);
    const seen = await brandOf(first);
    const query = { seenMainColor: seen.look?.mainColor, seenAccentColor: seen.look?.accentColor };
    const newer = { accentColor: '#123456' };
    await putLook(second, newer).expect(200);
    const recorded = await brandChanges(id);
    const refused = await putLook(first, { mainColor: '#111111', accentColor: '#222222' })
      .query(query)
      .expect(409);
    expect(refused.body.error.code).toBe('conflict');
    expect((await brandOf(viewer)).look).toEqual({ ...LOOK, ...newer });
    await putLook(first, newer).query(query).expect(200);
    expect(await brandChanges(id)).toEqual(recorded);

    const changed = { mainColor: '#111111' };
    await putLook(first, changed).query(query).expect(200);
    expect((await brandOf(viewer)).look).toEqual({ ...changed, ...newer });
    expect(await brandChanges(id)).toEqual([
      ...recorded,
      { action: 'brand.look_changed', actorId: first.id, details: {} },
    ]);
  });

  it('accepts only one of two competing first saves from the default color', async () => {
    const id = await seedOrganisation(t.db);
    const first = await seedPrincipal(t, id, 'admin');
    const second = await seedPrincipal(t, id, 'admin');
    await putLook(first, LOOK).query({ seenMainColor: 'red' }).expect(400);
    await putLook(first, LOOK).query({ seenMainColor: '#333333' }).expect(409);
    expect((await brandOf(first)).look).toBeNull();
    const query = { seenMainColor: '#10515a' };
    const results = await Promise.all([
      putLook(first, { mainColor: '#111111' }).query(query),
      putLook(second, { mainColor: '#222222' }).query(query),
    ]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    const winner = results.find(({ status }) => status === 200);
    expect((await brandOf(first)).look).toEqual(winner?.body.look);
    expect(await brandChanges(id)).toHaveLength(1);
  });

  it('records the first look even at defaults, then only colors that change', async () => {
    const id = await seedOrganisation(t.db);
    const editor = await seedPrincipal(t, id, 'admin');
    const defaults = { mainColor: '#10515A', accentColor: '#D9A73E' };
    const changed = { action: 'brand.look_changed', actorId: editor.id, details: {} };
    await putLook(editor, defaults).expect(200);
    expect(await brandChanges(id)).toEqual([changed]);

    const { brandLooks } = schema;
    const here = eq(brandLooks.organisationId, id);
    const updatedAt = new Date('2020-01-01T00:00:00Z');
    await t.db.update(brandLooks).set({ updatedAt }).where(here);
    await putLook(editor, { mainColor: defaults.mainColor }).expect(200);
    expect(await t.db.select().from(brandLooks).where(here)).toMatchObject([{ updatedAt }]);

    await Promise.all([
      putLook(editor, { mainColor: LOOK.mainColor }).expect(200),
      putLook(editor, { accentColor: LOOK.accentColor }).expect(200),
    ]);
    await putLook(editor, LOOK).expect(200);
    await putLook(editor, { accentColor: LOOK.accentColor }).expect(200);
    expect((await brandOf(editor)).look).toEqual(LOOK);
    expect(await brandChanges(id)).toEqual([changed, changed, changed]);
  });

  it('are read back by everyone in the organisation, and by nobody else', async () => {
    expect((await putLook(admin, LOOK)).body).toEqual({ ...NO_PICTURE, look: LOOK });
    await putLook(admin, { ...LOOK, mainColor: '#1F2A37' });
    expect((await brandOf(learner)).look).toEqual({ ...LOOK, mainColor: '#1F2A37' });
    expect((await brandOf(otherAdmin)).look).toBeNull();
  });

  it('merges either color into the latest pair and defaults only the first insert', async () => {
    const { mainColor, accentColor } = LOOK;
    expect((await putLook(otherAdmin, { accentColor })).body.look).toEqual({
      mainColor: '#10515A',
      accentColor,
    });
    expect((await putLook(otherAdmin, { mainColor })).body.look).toEqual(LOOK);
    await putLook(otherAdmin, { accentColor: '#ABCDEF' });
    expect((await brandOf(otherAdmin)).look).toEqual({ mainColor, accentColor: '#ABCDEF' });
    await putLook(otherAdmin, {}).expect(400);
    await putLook(otherAdmin, { mainColor, extra: true }).expect(400);
  });

  it('are refused from a learner, and when a color is not one', async () => {
    expect((await putLook(learner, LOOK)).status).toBe(403);
    expect((await putLook(admin, { ...LOOK, mainColor: 'red;}' })).status).toBe(400);
  });
});

describe('desktop downloads', () => {
  it('requires an admin, validates the choice and changes only the current LMS', async () => {
    const path = '/admin/desktop-app';
    expect((await brandOf(learner)).desktopApp).toBeUndefined();
    expect((await as(learner).put(path).send({ visible: true })).status).toBe(403);
    expect((await as(admin).put(path).send({ visible: 'false' })).status).toBe(400);
    expect((await as(admin).put(path).send({ visible: true })).status).toBe(200);
    expect((await brandOf(learner)).desktopApp).toBe(true);
    expect((await brandOf(otherAdmin)).desktopApp).toBeUndefined();
    await as(admin).put(path).send({ visible: false });
    expect((await brandOf(learner)).desktopApp).toBeUndefined();
    expect((await auditAbout(t, org)).at(-1)).toMatchObject({
      action: 'brand.desktop_changed',
      actorId: admin.id,
    });
  });
});

describe('the learner theme', () => {
  const putTheme = (principal: Principal, theme: unknown) =>
    as(principal).put('/admin/brand/theme').send({ theme });

  it.each([
    [null, 'paper', 'studio'],
    ['atlas', 'studio', 'paper'],
    ['paper', null, 'atlas'],
  ])('keeps a change from %s to %s over a stale save of %s', async (initial, peer, wanted) => {
    const id = await seedOrganisation(t.db);
    const first = await seedPrincipal(t, id, 'admin');
    const second = await seedPrincipal(t, id, 'admin');
    const viewer = await seedPrincipal(t, id);
    await putTheme(first, initial).expect(200);
    const seenTheme = (await brandOf(first)).theme ?? 'none';
    await putTheme(second, peer).expect(200);
    const records = await brandChanges(id);
    const refused = await putTheme(first, wanted).query({ seenTheme }).expect(409);
    expect(refused.body.error.code).toBe('conflict');
    expect((await brandOf(viewer)).theme).toBe(peer);
    await putTheme(first, peer).query({ seenTheme }).expect(200);
    expect(await brandChanges(id)).toEqual(records);

    await putTheme(first, wanted)
      .query({ seenTheme: peer ?? 'none' })
      .expect(200);
    expect((await brandOf(viewer)).theme).toBe(wanted);
    expect(await brandChanges(id)).toEqual([
      ...records,
      { action: 'brand.theme_changed', actorId: first.id, details: {} },
    ]);
  });

  it('refuses an unknown observed theme without saving', async () => {
    const id = await seedOrganisation(t.db);
    const editor = await seedPrincipal(t, id, 'admin');
    await putTheme(editor, 'paper').query({ seenTheme: 'unknown' }).expect(400);
    expect(await brandChanges(id)).toEqual([]);
  });

  it('records only theme transitions, including concurrent saves and returning to default', async () => {
    const id = await seedOrganisation(t.db);
    const editor = await seedPrincipal(t, id, 'admin');
    const changed = { action: 'brand.theme_changed', actorId: editor.id, details: {} };
    await putTheme(editor, null).expect(200);
    expect(await brandChanges(id)).toEqual([]);
    await Promise.all([
      putTheme(editor, 'studio').expect(200),
      putTheme(editor, 'studio').expect(200),
    ]);
    expect((await brandOf(editor)).theme).toBe('studio');
    expect(await brandChanges(id)).toEqual([changed]);
    await putTheme(editor, null).expect(200);
    await putTheme(editor, null).expect(200);
    expect((await brandOf(editor)).theme).toBeNull();
    expect(await brandChanges(id)).toEqual([changed, changed]);
  });

  it('is read back by every learner of the organization, and by nobody else', async () => {
    expect((await putTheme(admin, 'studio')).body).toMatchObject({ theme: 'studio' });
    expect((await brandOf(learner)).theme).toBe('studio');
    expect((await brandOf(otherAdmin)).theme).toBeNull();
    const recorded = await auditAbout(t, org);
    expect(recorded.at(-1)).toMatchObject({ action: 'brand.theme_changed', actorId: admin.id });
  });

  it('goes back to the default', async () => {
    await putTheme(admin, null);
    expect((await brandOf(learner)).theme).toBeNull();
  });

  it('is refused from a learner, and when it is not a theme', async () => {
    expect((await putTheme(learner, 'studio')).status).toBe(403);
    expect((await putTheme(admin, 'neon')).status).toBe(400);
    expect((await brandOf(learner)).theme).toBeNull();
  });

  it('is the default when the one that was saved is gone', async () => {
    await t.db
      .update(schema.organisations)
      .set({ learnerTheme: 'gone' as 'paper' })
      .where(eq(schema.organisations.id, org));
    const answer = await as(learner).get('/me/brand');
    expect(answer.status).toBe(200);
    expect(answer.body).toMatchObject({ theme: null });
    await putTheme(admin, 'studio').query({ seenTheme: 'none' }).expect(200);
    await putTheme(admin, null);
  });
});

describe('what is refused', () => {
  it('a learner who tries to change or remove it', async () => {
    expect((await put(learner, bodyOf(PNG))).status).toBe(403);
    expect((await remove(learner)).status).toBe(403);
  });

  it.each([
    ['a web page called a picture', bodyOf(Buffer.from('<script>alert(1)</script>'))],
    ['a JPEG called a PNG', bodyOf(JPEG)],
    ['an SVG, which can carry scripts', bodyOf(Buffer.from('<svg/>'), 'image/svg+xml')],
    ['text that is not base64', { contentType: 'image/png', data: '%%%' }],
    ['nothing', { contentType: 'image/png', data: '' }],
    ['a picture over the limit', bodyOf(Buffer.concat([PNG, Buffer.alloc(PICTURE_MAX_BYTES)]))],
  ])('%s', async (_what, body) => {
    const res = await put(admin, body);
    expect(res.status).toBe(400);
    expect(ErrorBody.parse(res.body).error.code).toBe('validation_failed');
    expect((await brandOf(admin)).background).toBeNull();
  });

  it('nothing at exactly the limit', async () => {
    const full = Buffer.concat([PNG, Buffer.alloc(PICTURE_MAX_BYTES - PNG.length)]);
    expect((await put(admin, bodyOf(full))).status).toBe(200);
    await remove(admin);
  });
});

it('the database keeps the same types and limit as the contract', () => {
  expect(schema.PICTURE_CONTENT_TYPES).toEqual(PICTURE_TYPES);
  expect(schema.PICTURE_BYTES).toBe(PICTURE_MAX_BYTES);
  expect(schema.LEARNER_THEME_IDS).toEqual(LEARNER_THEMES);
});
