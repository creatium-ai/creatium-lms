import { z } from 'zod';
import { pageLms } from '../_lms/page-lms';
import { forLms } from '../_lms/page-param';
import { fileRefused, SENT } from './copy';

const UPLOAD_MS = 5 * 60 * 1000;

/** A link sends no header of ours, so the address names the LMS. */
export const myFile = (id: string): string =>
  forLms(`/learner-api/me/prior-learning/${id}/file`, pageLms());
export const fileOf = (personId: string, id: string): string =>
  forLms(`/admin-api/people/${personId}/prior-learning/${id}/file`, pageLms());

const Refusal = z.object({ error: z.object({ code: z.string() }) });

/** Sends the file of one of the person's own. Null once it is kept, or why it is not. */
export async function sendFile(id: string, file: File): Promise<string | null> {
  try {
    const reply = await fetch(myFile(id), {
      method: 'PUT',
      headers: { 'content-type': 'application/octet-stream' },
      body: file,
      credentials: 'same-origin',
      signal: AbortSignal.timeout(UPLOAD_MS),
    });
    // Read to its end when it is kept too: an answer left unread is broken off by the next page.
    const answer: unknown = await reply.json().catch(() => null);
    if (reply.ok) {
      return null;
    }
    const refusal = Refusal.safeParse(answer);
    return fileRefused(refusal.data?.error.code);
  } catch {
    return SENT.lost;
  }
}
