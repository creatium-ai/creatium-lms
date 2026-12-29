import type { BrandLook } from '@open-lms/contracts';
import { STANDARD_LOOK } from '../../_brand/palette';

/** The look for one chosen color. The standard gold beside it says that there is no second one. */
export const lookOf = (mainColor: string): BrandLook => ({
  mainColor,
  accentColor: STANDARD_LOOK.accentColor,
});
