import { FOLD_PARTS } from './boxes';
import { PageContentsNode } from './contents-node';
import { PageEmbedNode } from './embed-node';
import { FindWords } from './find';
import { PageFootnoteNode, PageMathNode } from './inline-parts';
import { PagePackageNode } from './package-node';
import { PageButtonNode, PageNoteNode, PagePicture, PageVideoNode } from './nodes';
import { placeholder, WORD_PARTS } from './word-extensions';
import { WRITE_COPY } from './write-copy';

/** What the editor knows is what a page can hold. Anything else that is pasted is left out. */
export const EXTENSIONS = [
  ...WORD_PARTS,
  PagePicture,
  PageVideoNode,
  PageEmbedNode,
  PagePackageNode,
  PageButtonNode,
  PageNoteNode,
  PageMathNode,
  PageFootnoteNode,
  PageContentsNode,
  ...FOLD_PARTS,
  FindWords,
  placeholder((part) =>
    part === 'detailsSummary' ? WRITE_COPY.foldTitle : WRITE_COPY.placeholder,
  ),
];
