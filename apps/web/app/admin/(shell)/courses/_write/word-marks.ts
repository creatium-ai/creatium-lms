import { PageColor, WORD_FONTS, WORD_SIZES, type WordSize } from '@open-lms/contracts';
import { Mark, mergeAttributes } from '@tiptap/core';
import { colored } from '../../../../_page/word-colors';

type Colored = 'color' | 'highlight';

const sizeOf = (value: unknown): WordSize | null =>
  WORD_SIZES.find((size) => size === value) ?? null;

export const colorOf = (value: unknown): PageColor | null => {
  const color = PageColor.safeParse(value);
  return color.success ? color.data : null;
};

/** `style` as text: the editor writes attributes out as they are. */
const styleOf = (style: Record<string, string> = {}): { style?: string } => {
  const text = Object.entries(style).map(([name, value]) => `${name}:${value}`);
  return text.length > 0 ? { style: text.join(';') } : {};
};

/** A color as the editor writes it out. Nothing for one that a page does not know. */
export function attributesOf(kind: Colored | 'cell', value: unknown): Record<string, string> {
  const known = colorOf(value);
  if (known === null) {
    return {};
  }
  const { style, ...data } = colored(kind, known) as { style?: Record<string, string> };
  return { ...data, 'data-page-color': known, ...styleOf(style) };
}

/**
 * The color says its name in an attribute of its own, and only that is read again: a color that is
 * pasted from another program is left out, so a page keeps to the look of the company. What was
 * highlighted there gets a color of the page before it comes here (see `paste-colors.ts`).
 */
const colorMark = (name: Colored, tag: 'span' | 'mark') =>
  Mark.create({
    name,
    addAttributes: () => ({
      color: {
        default: null,
        parseHTML: (element: HTMLElement) => colorOf(element.dataset['pageColor']),
        renderHTML: ({ color }: Record<string, unknown>) => attributesOf(name, color),
      },
    }),
    parseHTML: () => [{ tag: `${tag}[data-${name}][data-page-color]` }],
    renderHTML: ({ HTMLAttributes }) => [tag, mergeAttributes(HTMLAttributes), 0],
  });

export const fontOf = (value: unknown) => WORD_FONTS.find((font) => font === value);

const FontMark = Mark.create({
  name: 'font',
  addAttributes: () => ({
    name: {
      default: null,
      parseHTML: (element: HTMLElement) => fontOf(element.dataset['wordFont']),
      renderHTML: ({ name }: Record<string, unknown>) => ({ 'data-word-font': fontOf(name) }),
    },
  }),
  parseHTML: () => WORD_FONTS.map((font) => ({ tag: `span[data-word-font="${font}"]` })),
  renderHTML: ({ HTMLAttributes }) => ['span', HTMLAttributes, 0],
});

const SizeMark = Mark.create({
  name: 'size',
  addAttributes: () => ({
    size: {
      default: null,
      parseHTML: (element: HTMLElement) => sizeOf(element.dataset['size']),
      renderHTML: ({ size }: Record<string, unknown>) => ({ 'data-size': sizeOf(size) }),
    },
  }),
  parseHTML: () => WORD_SIZES.map((size) => ({ tag: `span[data-size="${size}"]` })),
  renderHTML: ({ HTMLAttributes }) => ['span', HTMLAttributes, 0],
});

/** Above or under the line. Words are never both. */
const offLine = (name: string, other: string, tag: 'sub' | 'sup', align: string, key: string) =>
  Mark.create({
    name,
    excludes: other,
    parseHTML: () => [{ tag }, { style: `vertical-align=${align}` }],
    renderHTML: () => [tag, 0],
    addKeyboardShortcuts() {
      return { [key]: () => this.editor.commands.toggleMark(name) };
    },
  });

/** What words can have beside bold, italic, underlined and a link. */
export const WORD_MARKS = [
  colorMark('color', 'span'),
  colorMark('highlight', 'mark'),
  SizeMark,
  FontMark,
  offLine('subscript', 'superscript', 'sub', 'sub', 'Mod-,'),
  offLine('superscript', 'subscript', 'sup', 'super', 'Mod-.'),
];
