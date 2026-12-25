import { z } from 'zod';
import { BrandColor } from './brand.js';

/** The fonts a brand can be drawn in. All of them are open, so an install may ship them itself. */
export const OPEN_FONTS = [
  'Inter',
  'Roboto',
  'Open Sans',
  'Lato',
  'Montserrat',
  'Poppins',
  'Nunito',
  'Work Sans',
  'DM Sans',
  'Source Sans 3',
  'Raleway',
  'Manrope',
  'Merriweather',
  'Lora',
  'Playfair Display',
  'Source Serif 4',
] as const;
export const OpenFont = z.enum(OPEN_FONTS);
export type OpenFont = z.infer<typeof OpenFont>;

/** The website of a company, as somebody types it: `yourcompany.com`. */
export const WebsiteBrandBody = z.strictObject({ address: z.string().trim().min(1).max(300) });
export type WebsiteBrandBody = z.infer<typeof WebsiteBrandBody>;

export const FoundFont = z.object({
  font: OpenFont,
  /** False: the website has another font, and this open one is close to it. */
  isSame: z.boolean(),
});
export type FoundFont = z.infer<typeof FoundFont>;

/** How square the buttons of the website are. */
export const CornerShape = z.enum(['square', 'soft', 'round']);
export type CornerShape = z.infer<typeof CornerShape>;

/** As many as fit in one row on a phone. */
export const MOST_STRONGEST = 6;

/** What a website looks like. Null: it does not say, so the standard one stays. */
export const WebsiteBrand = z.object({
  colors: z.object({
    main: BrandColor.nullable(),
    second: BrandColor.nullable(),
    accent: BrandColor.nullable(),
    page: BrandColor.nullable(),
    card: BrandColor.nullable(),
    text: BrandColor.nullable(),
  }),
  /** The colors it uses most, to pick another main or second one from. */
  strongest: z.array(BrandColor).max(MOST_STRONGEST),
  headingFont: FoundFont.nullable(),
  bodyFont: FoundFont.nullable(),
  corners: CornerShape.nullable(),
});
export type WebsiteBrand = z.infer<typeof WebsiteBrand>;

/** A proposal: nothing is saved. Null when the website could not be read or shows no brand. */
export const WebsiteBrandAnswer = z.object({ brand: WebsiteBrand.nullable() });
export type WebsiteBrandAnswer = z.infer<typeof WebsiteBrandAnswer>;
