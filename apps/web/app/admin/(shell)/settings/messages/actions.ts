'use server';

import { MessageReportParams, MessageSettingsBody } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { changeMessageSettings, closeMessageReport } from '../../../../_api/messages';

const PATH = '/admin/settings/messages';
export type Saved = 'saved' | 'conflict' | 'failed';

export async function turnMessages(input: unknown): Promise<Saved> {
  const body = MessageSettingsBody.safeParse(input);
  if (!body.success) {
    return 'failed';
  }
  const result = await changeMessageSettings(body.data);
  if (result.ok) {
    revalidatePath(PATH);
    return 'saved';
  }
  return result.kind === 'conflict' ? 'conflict' : 'failed';
}

/** One that another admin closed already is closed too. */
export async function closeReport(id: string): Promise<Saved> {
  const params = MessageReportParams.safeParse({ id });
  if (!params.success) {
    return 'failed';
  }
  const result = await closeMessageReport(params.data.id);
  if (!result.ok && result.kind !== 'not_found') {
    return 'failed';
  }
  revalidatePath(PATH);
  return 'saved';
}
