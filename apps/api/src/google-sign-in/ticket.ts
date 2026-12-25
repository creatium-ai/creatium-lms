import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { type GooglePerson } from './provider.js';

const PURPOSE = 'open-lms/google-sign-in/company-ticket/v1';
/** Long enough to think of a company's name. */
const LIFETIME_MS = 30 * 60_000;

const Held = z.object({ id: z.string(), email: z.string(), until: z.number() });

const mac = (secret: string, payload: string): Buffer =>
  createHmac('sha256', createHmac('sha256', secret).update(PURPOSE).digest())
    .update(payload)
    .digest();

/** Google's proof of an address, for the page that asks for the company next. */
export function ticketFor(
  secret: string,
  { id, email }: Pick<GooglePerson, 'id' | 'email'>,
  now = Date.now(),
): string {
  const held = JSON.stringify({ id, email, until: now + LIFETIME_MS });
  const payload = Buffer.from(held).toString('base64url');
  return `${payload}.${mac(secret, payload).toString('base64url')}`;
}

/** Undefined for one that is not ours, was changed or is too old. */
export function readTicket(
  secret: string,
  ticket: string,
  now = Date.now(),
): GooglePerson | undefined {
  const [payload = '', signed = ''] = ticket.split('.');
  const expected = mac(secret, payload);
  const given = Buffer.from(signed, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return undefined;
  }
  const { id, email, until } = Held.parse(JSON.parse(Buffer.from(payload, 'base64url').toString()));
  // Given only for a mailbox that Google runs.
  return until > now ? { id, email, runsMailbox: true } : undefined;
}
