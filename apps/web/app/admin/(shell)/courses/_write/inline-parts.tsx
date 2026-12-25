'use client';

import { MAX_EQUATION_LENGTH, MAX_FOOTNOTE_LENGTH } from '@open-lms/contracts';
import { Node } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import type { Editor } from '@tiptap/core';
import type { JSX } from 'react';
import { PageMath } from '../../../../_page/PageMath';

const TEX = 'data-tex';

const MathView = ({ node, selected }: ReactNodeViewProps): JSX.Element => (
  <NodeViewWrapper as="span" data-part data-chosen={selected || undefined}>
    <PageMath tex={String(node.attrs.tex)} />
  </NodeViewWrapper>
);

/** An equation among the words. Chosen, it opens to be changed. */
export const PageMathNode = Node.create({
  name: 'math',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({
    tex: {
      default: '',
      parseHTML: (element) => (element.getAttribute(TEX) ?? '').slice(0, MAX_EQUATION_LENGTH),
      renderHTML: ({ tex }) => ({ [TEX]: String(tex) }),
    },
  }),
  parseHTML: () => [{ tag: `span[${TEX}]` }],
  renderHTML: ({ HTMLAttributes }) => ['span', HTMLAttributes],
  renderText: ({ node }) => String(node.attrs.tex),
  addNodeView: () => ReactNodeViewRenderer(MathView),
});

const NOTE = 'data-note';

/** Its number comes from the styles, which count them. */
const FootnoteView = ({ node, selected }: ReactNodeViewProps): JSX.Element => (
  <NodeViewWrapper
    as="sup"
    data-part
    data-footnote
    data-chosen={selected || undefined}
    title={String(node.attrs.text)}
  />
);

/** A number among the words, and what it says at the end of the page. */
export const PageFootnoteNode = Node.create({
  name: 'footnote',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({
    text: {
      default: '',
      parseHTML: (element) => (element.getAttribute(NOTE) ?? '').slice(0, MAX_FOOTNOTE_LENGTH),
      renderHTML: ({ text }) => ({ [NOTE]: String(text) }),
    },
  }),
  // Before the look of raised words, which is a `sup` too.
  parseHTML: () => [{ tag: `sup[${NOTE}]`, priority: 60 }],
  renderHTML: ({ HTMLAttributes }) => ['sup', HTMLAttributes],
  addNodeView: () => ReactNodeViewRenderer(FootnoteView),
});

/** The part among the words that is chosen by itself, and where it is. */
export function chosenPart({
  state: { selection },
}: Editor): { name: 'math' | 'footnote'; at: number } | null {
  const type = selection instanceof NodeSelection ? selection.node.type.name : null;
  return type === 'math' || type === 'footnote' ? { name: type, at: selection.from } : null;
}
