import type { BrandLook } from '@open-lms/contracts';
import { STANDARD_LOOK } from '../../_brand/palette';

/**
 * The look for one chosen color. The accent also tints the page, so the standard gold stays with
 * it and keeps the paper warm.
 */
export const lookOf = (mainColor: string): BrandLook => ({
  mainColor,
  accentColor: STANDARD_LOOK.accentColor,
});
