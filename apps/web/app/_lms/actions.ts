'use server';

import { cookies } from 'next/headers';
import { loadMe } from '../_api/me';
import { rememberLms } from './open-lms';

/** The person has read that the LMS they had open is not theirs to open. Says it once only. */
export async function keepOpenLmsAction(): Promise<void> {
  const who = await loadMe();
  if (who.kind === 'ok') {
    rememberLms(await cookies(), who.me.organisationId);
  }
}
