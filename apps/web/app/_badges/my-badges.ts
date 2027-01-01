import 'server-only';
import type { BrandLook, MyBadge } from '@open-lms/contracts';
import { readMyBadges } from '../_api/badges';
import { loadBrand } from '../_api/brand';
import type { ApiResult } from '../_api/call';
import { badgeColors } from './colors';
import type { CourseBadges } from './course-badges';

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

/** The badges that finishing a course gave the person. */
export async function readCourseBadges(courseId: string): Promise<ApiResult<CourseBadges>> {
  const [mine, { look }] = await Promise.all([readMyBadges(), loadBrand()]);
  if (!mine.ok) {
    return mine;
  }
  const given = mine.data.items.filter(({ earnedBy }) => earnedBy === courseId.toLowerCase());
  const items = given.map(({ id, name, shape, picture }) => ({ id, name, shape, picture }));
  return { ok: true, data: { items, colors: badgeColors(look) } };
}
