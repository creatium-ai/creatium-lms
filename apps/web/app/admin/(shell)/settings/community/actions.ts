'use server';

import { CommunitySettings } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { changeCommunitySettings } from '../../../../_api/community';

const PATH = '/admin/settings/community';
export type Saved = 'saved' | 'conflict' | 'failed';

export async function turnCommunity(input: unknown): Promise<Saved> {
  const body = CommunitySettings.safeParse(input);
  if (!body.success) {
    return 'failed';
  }
  const result = await changeCommunitySettings(body.data);
  if (result.ok) {
    revalidatePath(PATH);
    return 'saved';
  }
  return result.kind === 'conflict' ? 'conflict' : 'failed';
}
