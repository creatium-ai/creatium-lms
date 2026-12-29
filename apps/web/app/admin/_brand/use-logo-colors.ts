import { colorsIn } from './logo-colors';
import { useFromLogo } from '../../_brand/use-from-logo';

const NONE: readonly string[] = [];

/** The logo's own colors, or none while it is read, when it has none, and when it cannot be read. */
export const useLogoColors = (logo: string | null): readonly string[] =>
  useFromLogo<readonly string[]>(logo, colorsIn, NONE);
