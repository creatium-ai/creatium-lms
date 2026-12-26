'use client';

import { MAX_EQUATION_LENGTH } from '@open-lms/contracts';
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

/** The part among the words that is chosen by itself, and where it is. */
export function chosenPart({ state: { selection } }: Editor): { name: string; at: number } | null {
  const isPart = selection instanceof NodeSelection && selection.node.isInline;
  return isPart ? { name: selection.node.type.name, at: selection.from } : null;
}
