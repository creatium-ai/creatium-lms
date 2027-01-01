import type { BrandLook } from '@open-lms/contracts';
import { drawnLook, STANDARD_LOOK } from '../_brand/palette';

/** The two colors a badge is drawn in: those of the company, or ours until it has any. */
export const badgeColors = (look: BrandLook | null): BrandLook => drawnLook(look ?? STANDARD_LOOK);
