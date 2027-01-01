import 'server-only';
import type { BrandLook, MyBadge } from '@open-lms/contracts';
import { readMyBadges } from '../_api/badges';
import { loadBrand } from '../_api/brand';
import { badgeColors } from './colors';

export interface OwnBadges {
  items: readonly MyBadge[];
  colors: BrandLook;
}

/** The badges of the person, for their own settings. None when they cannot be read. */
export async function loadMyBadges(): Promise<OwnBadges | undefined> {
  const answer = await readMyBadges().catch(() => null);
  if (!answer?.ok || answer.data.items.length === 0) {
    return undefined;
  }
  return { items: answer.data.items, colors: badgeColors((await loadBrand()).look) };
}
