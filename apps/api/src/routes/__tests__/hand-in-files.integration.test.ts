import { randomUUID } from 'node:crypto';
import {
  ErrorBody,
  HAND_IN_FILE_LIMITS,
  HandInForReview,
  ItemLaunchResponse,
  MyHandIns,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { ASSIGNMENT_ITEM, seedCourse, seedItem, seedModule, seedUnit } from '@open-lms/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { docx, pdf } from '../../lesson-files/__tests__/file-bytes.js';

const BYTES = 'application/octet-stream';
const NO_CONTENT = { kind: null, contentUrl: null, completionRule: null, hasModules: true };

let w: World;
let trainer: Actor;

beforeAll(async () => {
  w = await openWorld();
  trainer = await w.actor(['manager']);
});
afterAll(async () => {
  await w.close();
});

const codeOf = (res: { status: number; body: unknown }) => [
  res.status,
  ErrorBody.parse(res.body).error.code,
];

/** Someone at an assignment that takes files, with the addresses about it. */
async function opened() {
  const who = await w.actor();
  const courseId = await seedCourse(w.db, w.org, NO_CONTENT);
  const module = await seedModule(w.db, { organisationId: w.org, courseId });
  const item = { ...ASSIGNMENT_ITEM, handInWays: 'text,link,file' };
  const itemId = await seedItem(w.db, module, 0, item);
  await w.db.insert(schema.enrolments).values({ organisationId: w.org, userId: who.id, courseId });
  const launched = await who.call('post', `/me/courses/${courseId}/items/${itemId}/launch`);
  const { attempt, content } = ItemLaunchResponse.parse(launched.body);
  const mine = `/me/attempts/${attempt.attemptId}`;
  const fileAt = (id: string) => `${mine}/hand-in-files/${id}`;
  const keep = (bytes: Buffer, name = 'Plan.pdf', id: string = randomUUID()) =>
    who.upload(`${fileAt(id)}?fileName=${encodeURIComponent(name)}`, bytes, BYTES);
  const handIn = (files: string[], id: string = randomUUID()) =>
    who.call('post', `${mine}/hand-ins`, { id, work: { format: 'text', text: 'My plan' }, files });
  return { who, content, fileAt, keep, handIn, course: `/progress/courses/${courseId}/hand-ins` };
}

describe('files beside the work for an assignment', () => {
  it('go from the learner to the trainer, each with the type its bytes have', async () => {
    const { who, content, fileAt, keep, handIn, course } = await opened();
    expect(content).toMatchObject({ accepts: ['text', 'link'], files: true });
    const [one, two, version] = [randomUUID(), randomUUID(), randomUUID()];
    await keep(pdf(), 'Plan.exe', one);
    const kept = MyHandIns.parse((await keep(docx(), 'Notes.docx', two)).body);
    expect(kept.files?.map(({ name }) => name)).toEqual(['Plan.exe', 'Notes.docx']);

    const handedIn = MyHandIns.parse((await handIn([one, two], version)).body);
    expect(handedIn).not.toHaveProperty('files');
    expect(handedIn.items[0]?.files).toHaveLength(2);
    const work = HandInForReview.parse((await trainer.call('get', `${course}/${version}`)).body);
    expect(work.versions[0]?.files?.[0]).toMatchObject({ id: one, type: 'application/pdf' });

    const shown = await trainer.call('get', `${course}/${version}/files/${one}`);
    expect(shown.status).toBe(200);
    expect(shown.headers).toMatchObject({
      'content-type': 'application/pdf',
      'content-disposition': expect.stringMatching(/^inline; filename="Plan\.exe\.pdf"/),
      'content-security-policy': expect.stringContaining("default-src 'none'"),
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, no-store',
    });
    const saved = await who.call('get', fileAt(two));
    expect(saved.headers['content-disposition']).toMatch(/^attachment; /);
  });

  it('are refused when they are something else, or too large', async () => {
    const { keep, handIn } = await opened();
    expect(codeOf(await keep(Buffer.from('<script>'), 'a.pdf'))).toEqual([415, 'unsupported_file']);
    const large = Buffer.alloc(HAND_IN_FILE_LIMITS.fileBytes + 1);
    expect(codeOf(await keep(large))).toEqual([413, 'payload_too_large']);
    expect(codeOf(await handIn([randomUUID()]))).toEqual([409, 'conflict']);
  });

  it('can be removed until they are handed in', async () => {
    const { who, fileAt, keep } = await opened();
    const id = randomUUID();
    await keep(pdf(), 'Plan.pdf', id);
    expect((await who.call('delete', fileAt(id))).body).toEqual({ items: [], canHandIn: true });
    expect(codeOf(await who.call('get', fileAt(id)))).toEqual([404, 'not_found']);
  });

  it('are for nobody else: no colleague, and no manager of another team', async () => {
    const { fileAt, keep, handIn, course } = await opened();
    const [id, version] = [randomUUID(), randomUUID()];
    await keep(pdf(), 'Plan.pdf', id);
    await handIn([id], version);
    const colleague = await w.actor();
    const elsewhere = await w.actor();
    await w.db.insert(schema.roleAssignments).values({
      ...{ organisationId: w.org, userId: elsewhere.id, role: 'manager' },
      orgUnitId: await seedUnit(w.db, w.org),
    });
    const theirs = `${course}/${version}/files/${id}`;
    expect(codeOf(await colleague.call('get', fileAt(id)))).toEqual([404, 'not_found']);
    expect(codeOf(await colleague.call('get', theirs))).toEqual([403, 'forbidden']);
    expect(codeOf(await elsewhere.call('get', theirs))).toEqual([404, 'not_found']);
  });
});
