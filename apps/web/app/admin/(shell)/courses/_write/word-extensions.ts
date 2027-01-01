import { textblockTypeInputRule } from '@tiptap/core';
import { Blockquote } from '@tiptap/extension-blockquote';
import { Heading } from '@tiptap/extension-heading';
import { ListItem, TaskItem, TaskList } from '@tiptap/extension-list';
import { Placeholder } from '@tiptap/extensions';
import { StarterKit } from '@tiptap/starter-kit';
import { linkOf } from './addresses';
import { TABLE_PARTS } from './boxes';
import { LineMark } from './line-here';
import { itemKeys, LineLooks } from './line-look';
import { WORD_MARKS } from './word-marks';

/** The title of the lesson is over the page, so what was a title elsewhere is a heading here. */
const LEVEL: Readonly<Record<string, 2 | 3>> = { h1: 2, h2: 2, h3: 3, h4: 3, h5: 3, h6: 3 };

/** What turns into a heading as it is typed at the start of a line: the same two sizes. */
const TYPED = [
  { find: /^#{1,2}\s$/, level: 2 },
  { find: /^###\s$/, level: 3 },
] as const;

const PageHeading = Heading.extend({
  parseHTML: () => Object.entries(LEVEL).map(([tag, level]) => ({ tag, attrs: { level } })),
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      // There is no larger one, as for "# " at the start of a line.
      'Mod-Alt-1': ({ editor }) => editor.commands.toggleHeading({ level: 2 }),
    };
  },
  addInputRules() {
    return TYPED.map(({ find, level }) =>
      textblockTypeInputRule({ find, type: this.type, getAttributes: { level } }),
    );
  },
}).configure({ levels: [2, 3] });

const IN_LIST = 'paragraph (paragraph | bulletList | orderedList | taskList)*';

/** Words, lists and tables: what every page we write has, also one without pictures. */
export const WORD_PARTS = [
  StarterKit.configure({
    blockquote: false,
    codeBlock: false,
    heading: false,
    listItem: false,
    link: {
      openOnClick: false,
      defaultProtocol: 'https',
      isAllowedUri: (address) => linkOf(address) !== null,
      // In code that stays as letters, an address would take the rest of the code along.
      shouldAutoLink: (address) => !/["<>]/.test(address),
      HTMLAttributes: { target: null, rel: null },
    },
  }),
  PageHeading,
  Blockquote.extend({ content: 'paragraph+' }),
  ListItem.extend({ content: IN_LIST, addKeyboardShortcuts: itemKeys }),
  TaskList,
  TaskItem.extend({ content: IN_LIST, addKeyboardShortcuts: itemKeys }).configure({ nested: true }),
  ...TABLE_PARTS,
  ...WORD_MARKS,
  LineLooks,
  LineMark,
];

/** It is there before the first press, too: the styles show it on an empty page only. */
export const placeholder = (text: (part: string) => string) =>
  Placeholder.configure({
    placeholder: ({ node }) => text(node.type.name),
    includeChildren: true,
    showOnlyWhenEditable: false,
    showOnlyCurrent: false,
  });
