import type { PaidSupport, SupportRequest } from '@open-lms/contracts';

/** A request as the list shows it. */
export interface RequestRow {
  id: string;
  subject: string;
  /** "Today", or a date such as "Dec 18". */
  when: string;
  sent: boolean;
}

export interface HelpView {
  /** The address to write to, while the LMS cannot send email itself. */
  writeTo?: string;
  /** Left out where none is offered. */
  paid?: PaidSupport;
  requests: RequestRow[];
}

const format = (withYear: boolean) =>
  new Intl.DateTimeFormat('en-US', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
    ...(withYear && { year: 'numeric' }),
  });
const THIS_YEAR = format(false);
const OTHER_YEAR = format(true);
const dayOf = (date: Date): string => date.toISOString().slice(0, 10);

function whenOf(iso: string, now: Date): string {
  const date = new Date(iso);
  if (dayOf(date) === dayOf(now)) {
    return 'Today';
  }
  const same = date.getUTCFullYear() === now.getUTCFullYear();
  return (same ? THIS_YEAR : OTHER_YEAR).format(date);
}

/** Made on the server, so the browser never works out another day than the page came with. */
export const toRow = (
  { id, subject, createdAt, sent }: SupportRequest,
  now = new Date(),
): RequestRow => ({ id, subject, when: whenOf(createdAt, now), sent });
