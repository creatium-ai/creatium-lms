import { z } from 'zod';
import { BrandColor } from '../brand.js';

/** Marks that say everything by their name. */
export const PLAIN_MARKS = [
  'bold',
  'italic',
  'underline',
  'strike',
  'code',
  'subscript',
  'superscript',
] as const;
export type PlainMark = (typeof PLAIN_MARKS)[number];

/** The company's own colors, by name: they change with its look, and each theme draws its own. */
export const PAGE_COLORS = ['main', 'accent', 'gray'] as const;
/** One of the company's, or `#RRGGBB`. Every theme moves that one as far as it must to be read. */
export const PageColor = z.union([z.enum(PAGE_COLORS), BrandColor]);
export type PageColor = z.infer<typeof PageColor>;

/** Beside the size of the words around it. The company's look sets that one. */
export const WORD_SIZES = ['small', 'large', 'huge'] as const;
export type WordSize = (typeof WORD_SIZES)[number];

// Stable family names keep the page portable without embedding font files or URLs.
export const WORD_FONTS = ['sans', 'serif', 'mono'] as const;
export type WordFont = (typeof WORD_FONTS)[number];

export type PageMark =
  | { type: 'font'; attrs: { name: WordFont } }
  | { type: PlainMark }
  | { type: 'link'; attrs: { href: string } }
  | { type: 'color' | 'highlight'; attrs: { color: PageColor } }
  | { type: 'size'; attrs: { size: WordSize } };

/** As many as there are kinds. */
const MAX_MARKS = 12;

export const marksWith = (href: z.ZodType<string, string>): z.ZodType<PageMark[], PageMark[]> =>
  z
    .array(
      z.discriminatedUnion('type', [
        z.strictObject({ type: z.enum(PLAIN_MARKS) }),
        z.strictObject({
          type: z.literal('font'),
          attrs: z.strictObject({ name: z.enum(WORD_FONTS) }),
        }),
        z.strictObject({ type: z.literal('link'), attrs: z.strictObject({ href }) }),
        z.strictObject({
          type: z.enum(['color', 'highlight']),
          attrs: z.strictObject({ color: PageColor }),
        }),
        z.strictObject({
          type: z.literal('size'),
          attrs: z.strictObject({ size: z.enum(WORD_SIZES) }),
        }),
      ]),
    )
    .max(MAX_MARKS);
