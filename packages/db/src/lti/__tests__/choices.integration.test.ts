import { eq, sql } from 'drizzle-orm';
import { courses } from '../../schema.js';
import { createCourse } from '../../courses/authoring.js';
import { copyCourse } from '../../courses/copy/index.js';
import { unnamed } from '../../__tests__/course-seeds.js';
import { it, expect } from 'vitest';
import { openTestDb, seedOrganisation } from '../../__tests__/test-db.js';
import { seedLtiLearner, TOOL_VALUES, digest, secret } from '../../__tests__/lti-seeds.js';
import {
  openChoice,
  startChoice,
  authenticateChoice,
  readChoice,
  finishChoice,
  ChoiceExpiredError,
} from '../choices.js';

it('binds a choice to its author and company, spends once and expires', async () => {
  const t = await openTestDb();
  try {
    const organisationId = await seedOrganisation(t.db);
    const targetLinkUri = TOOL_VALUES.targetLinkUri;
    const { userId, toolId } = await seedLtiLearner(t.db, organisationId, {
      deepLinkUrl: targetLinkUri,
    });
    const owner = { userId, organisationId };
    const startHash = digest(secret()),
      bind = digest(secret());
    const { launchId: id } = await openChoice(t.db, { ...owner, toolId, targetLinkUri, startHash });
    expect((await readChoice(t.db, id, owner))?.choice.expiresAt.getTime()).toBeLessThanOrEqual(
      Date.now() + 300_000,
    );
    expect(await startChoice(t.db, id, startHash, bind)).toBeDefined();
    expect(await startChoice(t.db, id, startHash, bind)).toBeUndefined();
    expect(await authenticateChoice(t.db, id, bind, targetLinkUri, () => true)).toBeDefined();
    const seen = await readChoice(t.db, id);
    expect(seen?.choice.expiresAt.getTime()).toBeGreaterThan(Date.now() + 3590_000);
    expect(seen).toBeDefined();
    if (!seen) {
      return;
    }
    const result = { outcome: 'chosen' as const, url: targetLinkUri, nonce: secret() };
    expect(await finishChoice(t.db, seen, result, () => false)).toBe(false);
    expect(await finishChoice(t.db, seen, result, () => true)).toBe(true);
    expect(await finishChoice(t.db, seen, result, () => true)).toBe(false);
    expect(
      await readChoice(t.db, id, { ...owner, organisationId: crypto.randomUUID() }),
    ).toBeUndefined();
    expect((await readChoice(t.db, id, owner))?.choice.expiresAt.getTime()).toBeGreaterThan(
      Date.now() + 86390_000,
    );
    const next = await openChoice(t.db, { ...owner, toolId, targetLinkUri, startHash });
    await startChoice(t.db, next.launchId, startHash, bind);
    await authenticateChoice(t.db, next.launchId, bind, targetLinkUri, () => true);
    const again = await readChoice(t.db, next.launchId);
    if (!again) {
      throw new Error('missing second choice');
    }
    expect(await finishChoice(t.db, again, result, () => true)).toBe(false);
    expect(await finishChoice(t.db, again, { ...result, nonce: secret() }, () => true)).toBe(true);
    await t.db.execute(sql`update lti_choices set expires_at=now() where id=${id}`);
    expect(await readChoice(t.db, id, owner)).toBeUndefined();
  } finally {
    await t.close();
  }
});

it('copies the exact chosen activity when a whole course is copied', async () => {
  const t = await openTestDb();
  try {
    const org = await seedOrganisation(t.db);
    const { courseId, toolId } = await seedLtiLearner(t.db, org);
    const url = 'https://tool.example.test/launch?activity=1';
    const ltiParams = JSON.stringify({ toolId, url, custom: { activity: 'one' } });
    await t.db.update(courses).set({ ltiParams }).where(eq(courses.id, courseId));
    const copied = await copyCourse(t.db, unnamed(org), courseId);
    expect(copied).toMatchObject({ course: { ltiParams } });
  } finally {
    await t.close();
  }
});

it('keeps a chosen activity when its author creates a course', async () => {
  const t = await openTestDb();
  try {
    const organisationId = await seedOrganisation(t.db);
    const url = TOOL_VALUES.targetLinkUri;
    const { userId, toolId } = await seedLtiLearner(t.db, organisationId, { deepLinkUrl: url });
    const owner = { organisationId, userId };
    const startHash = digest(secret());
    const bind = digest(secret());
    const { launchId: choiceId } = await openChoice(t.db, {
      ...owner,
      toolId,
      targetLinkUri: url,
      startHash,
    });
    await startChoice(t.db, choiceId, startHash, bind);
    await authenticateChoice(t.db, choiceId, bind, url, () => true);
    const choice = await readChoice(t.db, choiceId, owner);
    if (!choice) {
      throw new Error('Expected an open choice');
    }
    const custom = { item: 'one' };
    const result = { outcome: 'chosen' as const, url, toolAddress: true as const, custom };
    expect(await finishChoice(t.db, choice, { ...result, nonce: secret() }, () => true)).toBe(true);

    const actor = unnamed(organisationId);
    const content = {
      kind: 'lti' as const,
      contentUrl: url,
      ltiToolId: toolId,
      completionRule: 'tool_reports' as const,
      choiceId,
    };
    const values = { title: 'Chosen lesson', description: null, content };
    await expect(createCourse(t.db, actor, values)).rejects.toBeInstanceOf(ChoiceExpiredError);
    const course = await createCourse(t.db, { ...actor, id: userId }, values);
    expect(JSON.parse(course?.ltiParams ?? 'null')).toMatchObject({
      choiceId,
      toolAddress: true,
      toolId,
      url,
      custom: result.custom,
    });
  } finally {
    await t.close();
  }
});
