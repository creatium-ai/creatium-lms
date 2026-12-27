import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { type GooglePerson } from './provider.js';

const PURPOSE = 'open-lms/google-sign-in/company-ticket/v2';
/** Long enough to think of a company's name. */
const LIFETIME_MS = 30 * 60_000;

const Held = z.object({
  id: z.string(),
  email: z.string(),
  runsMailbox: z.boolean(),
  account: z.string().optional(),
  until: z.number(),
});

/** What the sign-in proved, carried on as it was. */
export interface Ticket {
  person: GooglePerson;
  /** The id of the account the company is for. Left out for somebody without one. */
  account?: string;
}

const mac = (secret: string, payload: string): Buffer =>
  createHmac('sha256', createHmac('sha256', secret).update(PURPOSE).digest())
    .update(payload)
    .digest();

/** For the page that asks for the company next. */
export function ticketFor(
  secret: string,
  { person: { id, email, runsMailbox }, account }: Ticket,
  now = Date.now(),
): string {
  const held = JSON.stringify({ id, email, runsMailbox, account, until: now + LIFETIME_MS });
  const payload = Buffer.from(held).toString('base64url');
  return `${payload}.${mac(secret, payload).toString('base64url')}`;
}

/** Undefined for one that is not ours, was changed or is too old. */
export function readTicket(secret: string, ticket: string, now = Date.now()): Ticket | undefined {
  const [payload = '', signed = ''] = ticket.split('.');
  const expected = mac(secret, payload);
  const given = Buffer.from(signed, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return undefined;
  }
  const { account, until, ...person } = Held.parse(
    JSON.parse(Buffer.from(payload, 'base64url').toString()),
  );
  return until > now ? { person, ...(account ? { account } : {}) } : undefined;
}
