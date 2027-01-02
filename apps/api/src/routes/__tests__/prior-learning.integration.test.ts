import { AddedPriorLearning, ErrorBody, MyPriorLearning } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { PDF_BYTES } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  openWorld,
  place,
  seedTree,
  type Caller,
  type Tree,
  type World,
} from '../../__tests__/org-tree-world.js';

let w: World;
let tree: Tree;
let learner: Caller;
let manager: Caller;

beforeAll(async () => {
  w = await openWorld();
  tree = await seedTree(w.db);
});
afterAll(() => w.close());
beforeEach(async () => {
  learner = await w.signedIn(tree.org);
  await place(w.db, tree.org, tree.sales, learner.id);
  manager = await w.signedIn(tree.org);
  await w.giveOver(tree.org, manager.id, tree.sales);
});

const MINE = '/me/prior-learning';
const BYTES = 'application/octet-stream';
const certificate = { title: 'First aid', issuer: 'Northwind Training', issuedOn: '2026-03-01' };
const theirs = (id = learner.id) => `/progress/people/${id}/prior-learning`;
const itemsOf = (body: unknown) => MyPriorLearning.parse(body).items;

async function add(more: object = { link: 'https://example.org/c/1' }): Promise<string> {
  const made = await w
    .as(learner)
    .post(MINE)
    .send({ ...certificate, ...more })
    .expect(201);
  return AddedPriorLearning.parse(made.body).added;
}
const sendFile = (id: string, bytes: Buffer, by = learner) =>
  w.as(by).put(`${MINE}/${id}/file`).set('Content-Type', BYTES).send(bytes);
const review = (id: string, body: object, by = manager) =>
  w.as(by).post(`${theirs()}/${id}/review`).send(body);

describe('learning from elsewhere', () => {
  it('is added with a file, opened by the reviewer and declined with a reason', async () => {
    const id = await add({});
    await sendFile(id, PDF_BYTES).expect(200, { type: 'application/pdf' });
    const seen = await w.as(manager).get(theirs()).expect(200);
    expect(seen.body).toMatchObject({
      canReview: true,
      items: [{ state: 'waiting', revision: 2 }],
    });

    const file = await w.as(manager).get(`${theirs()}/${id}/file`).buffer(true).expect(200);
    expect(file.headers).toMatchObject({
      'content-type': 'application/pdf',
      'content-disposition': 'attachment; filename=certificate.pdf',
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    });
    expect(Number(file.headers['content-length'])).toBe(PDF_BYTES.length);

    const reason = 'The name is not yours';
    await review(id, { revision: 2, decision: 'decline', reason }).expect(200);
    const mine = itemsOf((await w.as(learner).get(MINE).expect(200)).body);
    expect(mine).toMatchObject([{ state: 'declined', reason, revision: 3 }]);
  });

  it('names the new one, also when another is newer by the clock', async () => {
    const first = await add();
    await w.db
      .update(schema.priorLearning)
      .set({ createdAt: new Date(Date.now() + 60_000) })
      .where(eq(schema.priorLearning.id, first));
    const second = await add({});
    const mine = itemsOf((await w.as(learner).get(MINE).expect(200)).body);
    expect(mine.map(({ id }) => id)).toEqual([first, second]);
  });

  it('completes no course and sets no level when it is accepted', async () => {
    const before = await w.as(learner).get('/me/profile').expect(200);
    const id = await add();
    await review(id, { revision: 1, decision: 'accept' }).expect(200);
    expect((await w.as(learner).get('/me/profile').expect(200)).body).toEqual(before.body);
    const courses = await w.as(learner).get('/me/courses').expect(200);
    expect(courses.body).toMatchObject({ items: [] });
  });

  it('says why a change is refused', async () => {
    const id = await add({});
    const early = await review(id, { revision: 1, decision: 'accept' }).expect(409);
    expect(ErrorBody.parse(early.body).error.details).toMatchObject([{ path: 'body.decision' }]);
    await sendFile(id, Buffer.from('<h1>A certificate</h1>')).expect(415);
    await sendFile(id, PDF_BYTES).expect(200);
    const stale = await review(id, { revision: 1, decision: 'accept' }).expect(409);
    expect(ErrorBody.parse(stale.body).error.details).toMatchObject([{ path: 'body.revision' }]);
    await review(id, { revision: 2, decision: 'decline' }).expect(400);

    await review(id, { revision: 2, decision: 'accept' }).expect(200);
    await sendFile(id, PDF_BYTES).expect(409);
    await w.as(learner).delete(`${MINE}/${id}`).expect(409);
  });

  it('is closed to everybody who does not review the person', async () => {
    const id = await add();
    await sendFile(id, PDF_BYTES).expect(200);
    const accept = { revision: 2, decision: 'accept' };
    const colleague = await w.signedIn(tree.org);
    await w.as(colleague).get(`${MINE}/${id}/file`).expect(404);
    await w.as(colleague).delete(`${MINE}/${id}`).expect(404);
    await sendFile(id, PDF_BYTES, colleague).expect(404);
    await w.as(colleague).get(theirs()).expect(403);

    const elsewhere = await w.signedIn(tree.org);
    await w.giveOver(tree.org, elsewhere.id, tree.support);
    await w.as(elsewhere).get(theirs()).expect(404);
    await w.as(elsewhere).get(`${theirs()}/${id}/file`).expect(404);
    await review(id, accept, elsewhere).expect(404);

    const auditor = await w.signedIn(tree.org, 'auditor');
    const seen = await w.as(auditor).get(theirs()).expect(200);
    expect(seen.body).toMatchObject({ canReview: false });
    await review(id, accept, auditor).expect(403);
  });

  it('offers an auditor who also leads a team a review for that team only', async () => {
    const id = await add();
    const accept = { revision: 1, decision: 'accept' };
    const auditor = await w.signedIn(tree.org, 'auditor');
    await w.giveOver(tree.org, auditor.id, tree.support);
    const other = await w.as(auditor).get(theirs()).expect(200);
    expect(other.body).toMatchObject({ items: [{ id }], canReview: false });
    await review(id, accept, auditor).expect(404);

    await w.giveOver(tree.org, auditor.id, tree.sales);
    const own = await w.as(auditor).get(theirs()).expect(200);
    expect(own.body).toMatchObject({ canReview: true });
    await review(id, accept, auditor).expect(200);
  });

  it('is never reviewed by its own person', async () => {
    const admin = await w.signedIn(tree.org, 'it_admin');
    const made = await w
      .as(admin)
      .post(MINE)
      .send({ ...certificate, link: 'https://example.org/c/2' })
      .expect(201);
    const id = AddedPriorLearning.parse(made.body).added;
    const own = await w.as(admin).get(theirs(admin.id)).expect(200);
    expect(own.body).toMatchObject({ canReview: false });
    await w
      .as(admin)
      .post(`${theirs(admin.id)}/${id}/review`)
      .send({ revision: 1, decision: 'accept' })
      .expect(403);
  });
});
