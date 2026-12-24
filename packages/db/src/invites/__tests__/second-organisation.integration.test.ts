import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CompanyClosedError } from '../../company-access.js';
import { acceptInvite, linkFirstSignIn } from '../../first-sign-in.js';
import { organisations, users } from '../../schema.js';
import { cancelInvite } from '../change.js';
import {
  inviteOne,
  inviteRows,
  openWorld,
  RULES,
  seedScene,
  WEEK_MS,
  type Scene,
  type World,
} from './world.js';

let w: World;
let home: Scene;
let other: Scene;

beforeAll(async () => {
  w = await openWorld();
  home = await seedScene(w.db);
  other = await seedScene(w.db);
});
afterAll(() => w.close());

const inviteFrom = (scene: Scene, ends = WEEK_MS) => {
  const now = new Date();
  return inviteOne(w.db, scene.admin, { now, expiresAt: new Date(now.getTime() + ends) });
};
const personOf = async (id: string) => (await w.db.select().from(users).where(eq(users.id, id)))[0];

/** Somebody who signed in to the first organisation already. */
async function member() {
  const invited = await inviteFrom(home);
  const signIn = { subject: `subject-${crypto.randomUUID()}`, email: invited.email };
  await linkFirstSignIn(w.db, signIn);
  return { ...signIn, another: true };
}

describe('accepting an invite with an account that is in use', () => {
  it('ties nothing unless the account may have another', async () => {
    const signIn = { ...(await member()), another: false };
    const { email, tokenHash, personId } = await inviteFrom(other);
    expect(await acceptInvite(w.db, { ...signIn, email }, tokenHash)).toBeUndefined();
    expect(await personOf(personId)).toMatchObject({ externalId: null, status: 'invited' });
  });

  it('adds the second organisation and leaves the first as it was', async () => {
    const signIn = await member();
    const invited = await inviteFrom(other);
    const email = invited.email;

    const taken = await acceptInvite(w.db, { ...signIn, email }, invited.tokenHash);

    const [row] = await inviteRows(w.db, invited.personId);
    expect(taken).toEqual({
      organisationId: other.org,
      accepted: { inviteId: row.id, personId: invited.personId },
    });
    expect(row.acceptedAt).toBeInstanceOf(Date);
    expect(await personOf(invited.personId)).toMatchObject({
      externalId: signIn.subject,
      status: 'active',
      organisationId: other.org,
    });
    const mine = await w.db.select().from(users).where(eq(users.externalId, signIn.subject));
    expect(mine.map(({ organisationId }) => organisationId).sort()).toEqual(
      [home.org, other.org].sort(),
    );
  });

  it('leads back there when the same person opens the link again, and nobody else', async () => {
    const signIn = await member();
    const { tokenHash, email } = await inviteFrom(other);
    await acceptInvite(w.db, { ...signIn, email }, tokenHash);

    expect(await acceptInvite(w.db, { ...signIn, email }, tokenHash)).toEqual({
      organisationId: other.org,
    });
    expect(await acceptInvite(w.db, await member(), tokenHash)).toBeUndefined();
  });

  it('takes both the link and the invited email', async () => {
    const signIn = await member();
    const { tokenHash, personId, email } = await inviteFrom(other);

    expect(await acceptInvite(w.db, signIn, tokenHash)).toBeUndefined();
    expect(await acceptInvite(w.db, { ...signIn, email }, 'a'.repeat(64))).toBeUndefined();
    expect(await personOf(personId)).toMatchObject({ externalId: null, status: 'invited' });
  });

  it('takes no link that has ended or was cancelled', async () => {
    const signIn = await member();
    const ended = await inviteFrom(other, -1000);
    expect(
      await acceptInvite(w.db, { ...signIn, email: ended.email }, ended.tokenHash),
    ).toBeUndefined();

    const cancelled = await inviteFrom(other);
    await cancelInvite(w.db, other.admin, RULES.people, cancelled.personId);
    expect(
      await acceptInvite(w.db, { ...signIn, email: cancelled.email }, cancelled.tokenHash),
    ).toBeUndefined();
  });

  it('does not make the account two people in one organisation', async () => {
    const signIn = await member();
    const again = await inviteFrom(home);
    expect(
      await acceptInvite(w.db, { ...signIn, email: again.email }, again.tokenHash),
    ).toBeUndefined();
    expect(await personOf(again.personId)).toMatchObject({ externalId: null });
  });

  it('is refused by a closed organisation', async () => {
    const closing = await seedScene(w.db);
    const signIn = await member();
    const { email, tokenHash, personId } = await inviteFrom(closing);
    await w.db
      .update(organisations)
      .set({ closedAt: new Date() })
      .where(eq(organisations.id, closing.org));
    await expect(acceptInvite(w.db, { ...signIn, email }, tokenHash)).rejects.toThrow(
      CompanyClosedError,
    );
    expect(await personOf(personId)).toMatchObject({ externalId: null });
  });
});
