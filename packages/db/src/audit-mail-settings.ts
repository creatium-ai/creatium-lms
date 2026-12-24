/** Only the public sender and server belong in the log, even if given a complete row. */
export interface MailDetails {
  host: string;
  sender: string;
}

export function mailDetails({ host, sender }: MailDetails): MailDetails {
  if (typeof host !== 'string' || typeof sender !== 'string') {
    throw new Error('audit: expected a mail server and sender');
  }
  return { host, sender };
}
