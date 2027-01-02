'use server';

import { loadMe } from '../../_api/me';
import { decideShell } from '../_guard/decide';
import { findEverywhere } from './find';
import type { HitGroup } from './types';

/** What the admin area has with these words. Null when it could not be asked. Nothing is kept. */
export async function searchAction(text: unknown): Promise<HitGroup[] | null> {
  const decision = decideShell(await loadMe());
  return decision.kind === 'shell' ? findEverywhere(decision.me, text) : null;
}
