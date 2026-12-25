import { describe, expect, it } from 'vitest';
import { readTicket, ticketFor } from '../ticket.js';

const person = { id: '1001', email: 'kim@example.com' };
const MINUTE = 60_000;

describe('the ticket for the last step of a sign-up', () => {
  it('says who it is for, for half an hour', () => {
    const ticket = ticketFor('key', person, 0);
    expect(readTicket('key', ticket, 29 * MINUTE)).toEqual({ ...person, runsMailbox: true });
    expect(readTicket('key', ticket, 30 * MINUTE)).toBeUndefined();
  });

  it('is nothing once it was changed, or signed by somebody else', () => {
    const [payload, signed] = ticketFor('key', person).split('.');
    const other = Buffer.from(
      JSON.stringify({ id: '2', email: 'ria@example.com', until: Date.now() + MINUTE }),
    ).toString('base64url');
    expect(readTicket('key', `${other}.${signed}`)).toBeUndefined();
    expect(readTicket('other', `${payload}.${signed}`)).toBeUndefined();
    expect(readTicket('key', `${payload}.`)).toBeUndefined();
    expect(readTicket('key', '')).toBeUndefined();
  });
});
