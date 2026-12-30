import { textblockTypeInputRule } from '@tiptap/core';
import { Blockquote } from '@tiptap/extension-blockquote';
import { Heading } from '@tiptap/extension-heading';
import { ListItem, TaskItem, TaskList } from '@tiptap/extension-list';
import { Placeholder } from '@tiptap/extensions';
import { StarterKit } from '@tiptap/starter-kit';
import { linkOf } from './addresses';
import { BOXES } from './boxes';
import { PageContentsNode } from './contents-node';
import { PageEmbedNode } from './embed-node';
import { FindWords } from './find';
import { PageFootnoteNode, PageMathNode } from './inline-parts';
import { LineMark } from './line-here';
import { itemKeys, LineLooks } from './line-look';
import { PagePackageNode } from './package-node';
import { PageButtonNode, PageNoteNode, PagePicture, PageVideoNode } from './nodes';
import { WORD_MARKS } from './word-marks';
import { WRITE_COPY } from './write-copy';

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

/** What the editor knows is what a page can hold. Anything else that is pasted is left out. */
export const EXTENSIONS = [
  StarterKit.configure({
    blockquote: false,
    codeBlock: false,
    heading: false,
    listItem: false,
    link: {
      openOnClick: false,
      defaultProtocol: 'https',
      isAllowedUri: (address) => linkOf(address) !== null,
      HTMLAttributes: { target: null, rel: null },
    },
  }),
  PageHeading,
  Blockquote.extend({ content: 'paragraph+' }),
  ListItem.extend({ content: IN_LIST, addKeyboardShortcuts: itemKeys }),
  TaskList,
  TaskItem.extend({ content: IN_LIST, addKeyboardShortcuts: itemKeys }).configure({ nested: true }),
  PagePicture,
  PageVideoNode,
  PageEmbedNode,
  PagePackageNode,
  PageButtonNode,
  PageNoteNode,
  PageMathNode,
  PageFootnoteNode,
  PageContentsNode,
  ...BOXES,
  ...WORD_MARKS,
  LineLooks,
  FindWords,
  LineMark,
  // It is there before the first press, too: the styles show it on an empty page only.
  Placeholder.configure({
    placeholder: ({ node }) =>
      node.type.name === 'detailsSummary' ? WRITE_COPY.foldTitle : WRITE_COPY.placeholder,
    includeChildren: true,
    showOnlyWhenEditable: false,
    showOnlyCurrent: false,
  }),
];
