import { z } from 'zod';
import { marksWith, type PageMark } from './page-marks.js';

/** A list in a list in a list. What is deeper is refused, so no page can nest without end. */
export const MAX_LIST_DEPTH = 5;
/** A line without one starts at the side where its language starts. */
export const LINE_SIDES = ['center', 'end', 'justify'] as const;
export type LineSide = (typeof LINE_SIDES)[number];
export const LINE_SPACINGS = ['tight', 'wide'] as const;
export type LineSpacing = (typeof LINE_SPACINGS)[number];
export const MAX_INDENT = 4;

/** Where a line stands. One that says nothing stands as the page has it. */
export interface LineLook {
  align?: LineSide;
  indent?: number;
  spacing?: LineSpacing;
}
export const MAX_EQUATION_LENGTH = 1000;
/** An equation among the words, as its author typed it in LaTeX. */
export interface PageEquation {
  type: 'math';
  attrs: { tex: string };
}
export const MAX_FOOTNOTE_LENGTH = 1000;
/** Said at the end of the page. Its number is its place among the others. */
export interface PageFootnote {
  type: 'footnote';
  attrs: { text: string };
}
export type PageInline =
  | { type: 'text'; text: string; marks?: PageMark[] }
  | { type: 'hardBreak' }
  | PageEquation
  | PageFootnote;
export interface PageParagraph {
  type: 'paragraph';
  attrs?: LineLook;
  content?: PageInline[];
}
export interface PageListItem {
  type: 'listItem';
  content: (PageParagraph | PageList)[];
}
export interface PageCheckItem {
  type: 'taskItem';
  attrs: { checked: boolean };
  content: (PageParagraph | PageList)[];
}
export type PageList =
  | { type: 'bulletList' | 'orderedList'; content: PageListItem[] }
  | { type: 'taskList'; content: PageCheckItem[] };

/** Neither a NUL nor half a character: the database keeps neither. */
export const PageText = z
  .string()
  .min(1)
  .refine((text) => !/[\0\p{Cs}]/u.test(text), 'Some characters cannot be kept');

export const lineLook = {
  align: z.enum(LINE_SIDES).optional(),
  indent: z.int().min(1).max(MAX_INDENT).optional(),
  spacing: z.enum(LINE_SPACINGS).optional(),
};

export const paragraphWith = (href: z.ZodType<string, string>) => {
  const inline = z.discriminatedUnion('type', [
    z.strictObject({
      type: z.literal('text'),
      text: PageText,
      marks: marksWith(href).optional(),
    }),
    z.strictObject({ type: z.literal('hardBreak') }),
    z.strictObject({
      type: z.literal('footnote'),
      attrs: z.strictObject({ text: PageText.max(MAX_FOOTNOTE_LENGTH).regex(/\S/) }),
    }),
    z.strictObject({
      type: z.literal('math'),
      attrs: z.strictObject({ tex: PageText.max(MAX_EQUATION_LENGTH).regex(/\S/) }),
    }),
  ]);
  return {
    inline,
    paragraph: z.strictObject({
      type: z.literal('paragraph'),
      attrs: z.strictObject(lineLook).optional(),
      content: z.array(inline).optional(),
    }),
  };
};

export type Paragraph = ReturnType<typeof paragraphWith>['paragraph'];

export function listOf(paragraph: Paragraph, depth: number): z.ZodType<PageList, PageList> {
  const part: z.ZodType<PageParagraph | PageList, PageParagraph | PageList> =
    depth > 1 ? z.union([paragraph, listOf(paragraph, depth - 1)]) : paragraph;
  const content = z.array(part).min(1);
  const check = z.strictObject({
    type: z.literal('taskItem'),
    attrs: z.strictObject({ checked: z.boolean() }),
    content,
  });
  return z.discriminatedUnion('type', [
    z.strictObject({
      type: z.enum(['bulletList', 'orderedList']),
      content: z.array(z.strictObject({ type: z.literal('listItem'), content })).min(1),
    }),
    z.strictObject({ type: z.literal('taskList'), content: z.array(check).min(1) }),
  ]);
}
