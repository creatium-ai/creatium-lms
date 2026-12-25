import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { schema } from '@open-lms/db';
import {
  kitOf,
  openGoogleWorld,
  PATH,
  somebody,
  type GoogleWorld,
  type Kit,
  type Somebody,
} from './world.js';

let w: GoogleWorld;
let k: Kit;
beforeAll(async () => {
  w = await openGoogleWorld();
  k = kitOf(w);
});
afterAll(() => w.close());

describe('the page of an invite', () => {
  const waiting = { credentials: [], roles: ['default-roles-lms', 'lms-invited'] };

  it('lets the invited person into the account that waits, by the name Google gives', async () => {
    const who = somebody();
    const user = k.account(who.email, waiting);
    const { invite } = await k.invite(who.email);
    const answer = await k.press({ ...who, name: 'Kim Ash' }, { invite });
    expect(k.opens(answer)).toBe(user.id);
    expect(user).toMatchObject({ firstName: 'Kim', lastName: 'Ash', credentials: [] });
    expect(await k.linkedIn(who.email)).toHaveLength(1);
    expect(await k.links(who.sub)).toHaveLength(1);
  });

  it('signs in somebody who has an account already', async () => {
    const who = somebody();
    const { id } = k.account(who.email);
    const { invite } = await k.invite(who.email);
    expect(k.opens(await k.press(who, { invite }))).toBe(id);
  });

  it('is for the address that was invited only', async () => {
    const who = somebody();
    const user = k.account(who.email, waiting);
    const { invite } = await k.invite(who.email);
    expect(await k.press(somebody(), { invite })).toEqual({ kind: 'other_email' });
    expect(user.roles).toEqual(waiting.roles);
  });

  it('leaves the first way in to the invite or a code on every other page', async () => {
    const who = somebody();
    const user = k.account(who.email, waiting);
    await k.invite(who.email);
    for (const more of [{}, { signUp: true } as const]) {
      expect(await k.press(who, more)).toEqual({ kind: 'code', email: who.email });
    }
    expect(user.roles).toEqual(waiting.roles);
    expect(await k.links(who.sub)).toEqual([]);
  });

  it('asks for the email where Google does not run the mailbox', async () => {
    const email = `kim-${crypto.randomUUID()}@example.test`;
    k.account(email, waiting);
    const { invite } = await k.invite(email);
    expect(await k.press({ sub: somebody().sub, email }, { invite })).toEqual({
      kind: 'use_email',
    });
  });

  it('leaves a company with its own sign-in alone', async () => {
    const who = somebody();
    k.account(who.email, waiting);
    const { invite, organisationId } = await k.invite(who.email);
    await k.signsInItself(organisationId);
    expect(await k.press(who, { invite })).toEqual({ kind: 'refused' });
  });

  it('works for one company while another with its own sign-in waits for the same person', async () => {
    const who = somebody();
    const { id } = k.account(who.email);
    await k.signsInItself((await k.invite(who.email)).organisationId);
    const { invite } = await k.invite(who.email);
    expect(k.opens(await k.press(who, { invite }))).toBe(id);
  });

  it('answers a link that does not work as the page itself does', async () => {
    const answer = await k.pressFor(somebody(), { invite: 'x'.repeat(43) });
    expect(answer).toMatchObject({ status: 404, body: { error: { code: 'not_found' } } });
  });
});

describe('the sign-up page', () => {
  const ticketOf = async (who: Somebody): Promise<string> => {
    const answer = await k.press(who, { signUp: true });
    if (answer.kind !== 'company') {
      throw new Error(`expected a company to be asked, got ${answer.kind}`);
    }
    return answer.ticket;
  };
  let serial = 0;
  const START_AGAIN = { status: 400, body: { error: { details: [{ path: 'body.ticket' }] } } };
  const company = () => ({ name: 'Ash', slug: `ash-${++serial}` });
  const make = (ticket: string, typed = company()) =>
    w.post(`${PATH}/company`, { ...typed, ticket });

  it('asks somebody new for their company, and then opens it with them as its admin', async () => {
    const who = somebody();
    const ticket = await ticketOf(who);
    expect(w.keycloak.userOf(who.email)).toBeUndefined();
    const typed = company();
    const { status, body } = await make(ticket, typed);
    expect(status).toBe(200);
    expect(body).toMatchObject({ kind: 'sign_in', email: who.email });
    const user = w.keycloak.userOf(who.email)!;
    expect(k.opens(body as never)).toBe(user.id);
    expect(user.credentials).toEqual([]);

    const [person, ...others] = await k.peopleWith(who.email);
    expect(others).toEqual([]);
    const roles = await w.t.db
      .select()
      .from(schema.roleAssignments)
      .where(eq(schema.roleAssignments.userId, person.id));
    expect(roles).toMatchObject([{ role: 'it_admin' }]);
    expect(await k.linkedIn(who.email)).toMatchObject([{ actorId: person.id, details: {} }]);
    // From now on the button signs them in, on every page.
    expect((await k.press(who, { signUp: true })).kind).toBe('sign_in');
    expect((await k.press(who)).kind).toBe('sign_in');
  });

  it('gives a company to an account that is in none, and keeps the account', async () => {
    const who = somebody();
    const { id } = k.account(who.email);
    const { body } = await make(await ticketOf(who));
    expect(k.opens(body as never)).toBe(id);
    expect(await k.peopleWith(who.email)).toMatchObject([{ externalId: id }]);
  });

  /** A ticket for an account in no company. */
  const moved = async (email: string) => {
    const who = somebody();
    const mine = k.account(who.email);
    expect(k.opens(await k.press(who))).toBe(mine.id);
    return { mine, ticket: await ticketOf({ ...who, email }) };
  };

  it.each([
    ['known', true],
    ['new', false],
  ])('takes a ticket with what the sign-in proved, for a %s address', async (_who, isKnown) => {
    const email = `ria-${crypto.randomUUID()}@example.test`;
    if (isKnown) {
      k.account(email);
    }
    const { mine, ticket } = await moved(email);
    mine.email = `new-${mine.email}`;
    expect(await make(ticket)).toMatchObject(START_AGAIN);
    expect(await k.peopleWith(email)).toEqual([]);
    expect(await k.peopleWith(mine.email)).toEqual([]);
  });

  it('makes the company for the account the ticket was made for', async () => {
    const { mine, ticket } = await moved(`ria-${crypto.randomUUID()}@example.test`);
    const { status, body } = await make(ticket);
    expect([status, k.opens(body as never)]).toEqual([200, mine.id]);
    expect(await k.peopleWith(mine.email!)).toMatchObject([{ externalId: mine.id }]);
  });

  it('takes a ticket for the account it was made for only', async () => {
    const who = somebody();
    const first = k.account(who.email);
    const ticket = await ticketOf(who);
    first.email = `new-${who.email}`;
    k.account(who.email);
    expect(await make(ticket)).toMatchObject(START_AGAIN);

    const other = somebody();
    const forNobody = await ticketOf(other);
    k.account(other.email);
    expect(await make(forNobody)).toMatchObject(START_AGAIN);
    expect(await k.peopleWith(other.email)).toEqual([]);
  });

  it('counts with the codes of a sign-up from one address', async () => {
    vi.stubEnv('COMPANY_SIGN_UP_CONFIRMS_PER_IP', '2');
    w.restart();
    const answers = [];
    for (let tries = 0; tries < 3; tries++) {
      answers.push((await make('a.' + 'A'.repeat(43))).status);
    }
    expect(answers).toEqual([400, 400, 429]);
    vi.stubEnv('COMPANY_SIGN_UP_CONFIRMS_PER_IP', '');
    w.restart();
  });

  it.each([
    ['somebody new', false],
    ['an account that was in none', true],
  ])('takes a ticket once, from %s', async (_who, hasAccount) => {
    const who = somebody();
    if (hasAccount) {
      k.account(who.email);
    }
    const ticket = await ticketOf(who);
    expect((await make(ticket)).status).toBe(200);
    expect(await make(ticket)).toMatchObject(START_AGAIN);
    expect(await k.peopleWith(who.email)).toHaveLength(1);
    // The button itself still lets them in.
    expect((await k.press(who, { signUp: true })).kind).toBe('sign_in');
  });

  it.each([
    ['somebody new', false],
    ['an account that was in none', true],
  ])('makes one company when %s sends a ticket twice at once', async (_who, hasAccount) => {
    const who = somebody();
    if (hasAccount) {
      k.account(who.email);
    }
    const ticket = await ticketOf(who);
    const answers = await Promise.all([make(ticket), make(ticket)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 400]);
    expect(answers.find(({ status }) => status === 400)).toMatchObject(START_AGAIN);
    expect(await k.peopleWith(who.email)).toHaveLength(1);
  });

  it('simply signs in somebody who has an LMS', async () => {
    const who = somebody();
    const { id } = k.account(who.email);
    await k.company(who.email, { externalId: id });
    expect(k.opens(await k.press(who, { signUp: true }))).toBe(id);
  });

  it('asks for the email where Google does not run the mailbox', async () => {
    const who = { ...somebody(), email: 'new@example.test' };
    expect(await k.press(who, { signUp: true })).toEqual({ kind: 'use_email' });
  });

  it('makes nothing for an address that was taken meanwhile, and offers another', async () => {
    const who = somebody();
    const ticket = await ticketOf(who);
    const typed = company();
    await w.t.db.insert(schema.organisations).values(typed);
    expect(await make(ticket, typed)).toMatchObject({
      status: 409,
      body: { error: { details: [{ path: 'body.slug', message: `${typed.slug}-2` }] } },
    });
    expect(await k.peopleWith(who.email)).toEqual([]);
    expect((await make(ticket)).status).toBe(200);
  });

  it('takes no ticket of somebody else’s making', async () => {
    const before = (await w.t.db.select().from(schema.organisations)).length;
    const [payload] = (await ticketOf(somebody())).split('.');
    expect(await make(`${payload}.${'A'.repeat(43)}`)).toMatchObject({
      status: 400,
      body: { error: { details: [{ path: 'body.ticket' }] } },
    });
    expect((await w.t.db.select().from(schema.organisations)).length).toBe(before);
  });

  it('only signs in where companies cannot sign up', async () => {
    vi.stubEnv('COMPANY_SIGN_UP', '');
    w.restart();
    expect(await k.press(somebody(), { signUp: true })).toEqual({ kind: 'no_account' });
    expect((await make('a.' + 'A'.repeat(43))).status).toBe(404);
    vi.stubEnv('COMPANY_SIGN_UP', 'true');
    w.restart();
  });
});
