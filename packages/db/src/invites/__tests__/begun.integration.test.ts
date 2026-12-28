import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { beginInviteMail, cancelInvite, replaceInviteLink } from '../change.js';
import { invitesOf } from '../read.js';
import {
  aHash,
  inviteOne,
  inviteRows,
  later,
  MINUTE_MS,
  NOW,
  openWorld,
  RULES,
  seedScene,
  WEEK_MS,
  type Scene,
  type World,
} from './world.js';

let w: World;
let s: Scene;

beforeAll(async () => {
  w = await openWorld();
  s = await seedScene(w.db);
});
afterAll(() => w.close());

const linkAt = (now: Date) => ({
  tokenHash: aHash(),
  now,
  expiresAt: new Date(now.getTime() + WEEK_MS),
  minGapMs: MINUTE_MS,
});
const summaryOf = async (id: string) => (await invitesOf(w.db, s.org, [id])).get(id);

describe('beginInviteMail', () => {
  it('is known of the link from then on, and changes nothing else that is read', async () => {
    const invited = await inviteOne(w.db, s.admin);
    const before = await summaryOf(invited.personId);
    expect(before).toMatchObject({ mailBegunAt: null, mail: null, sentAt: NOW, queued: true });

    expect(await beginInviteMail(w.db, invited)).toBe(true);

    expect(await summaryOf(invited.personId)).toEqual({
      ...before,
      queued: false,
      mailBegunAt: expect.any(Date) as Date,
    });
  });

  it('starts anew with the next link, which the one before says nothing of', async () => {
    const invited = await inviteOne(w.db, s.admin);
    await beginInviteMail(w.db, invited);

    const next = linkAt(later(2 * MINUTE_MS));
    await replaceInviteLink(w.db, s.admin, RULES.people, invited.personId, next);

    expect(await summaryOf(invited.personId)).toMatchObject({ mailBegunAt: null, queued: true });
    expect(await beginInviteMail(w.db, invited)).toBe(false);
    expect(await summaryOf(invited.personId)).toMatchObject({ mailBegunAt: null });
  });

  it('is refused once the invite was canceled', async () => {
    const invited = await inviteOne(w.db, s.admin);
    await cancelInvite(w.db, s.admin, RULES.people, invited.personId);

    expect(await beginInviteMail(w.db, invited)).toBe(false);
    expect(await inviteRows(w.db, invited.personId)).toMatchObject([{ mailBegunAt: new Date(0) }]);
  });
});
