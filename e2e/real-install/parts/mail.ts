import { expect } from '@playwright/test';

const MAIL = 'http://127.0.0.1:8025/api/v1';

interface Mail {
  ID: string;
  To: { Address: string }[];
}

/** The ids of the mails one address got, the newest first. */
export async function inbox(email: string): Promise<string[]> {
  const response = await fetch(`${MAIL}/messages`);
  const { messages } = (await response.json()) as { messages: Mail[] };
  return messages.filter((mail) => mail.To.some((to) => to.Address === email)).map((m) => m.ID);
}

/** What the last of `count` mails to this address was sent for. */
export async function inMail(email: string, wanted: RegExp, count = 1): Promise<string> {
  await expect.poll(async () => (await inbox(email)).length).toBe(count);
  const [id] = await inbox(email);
  const response = await fetch(`${MAIL}/message/${id}`);
  const { Text } = (await response.json()) as { Text: string };
  const found = wanted.exec(Text)?.[0];
  if (!found) {
    throw new Error('The email did not hold what it is sent for.');
  }
  return found;
}

export const codeIn = (email: string, count = 1): Promise<string> =>
  inMail(email, /\b\d{6}\b/, count);
