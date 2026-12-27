'use client';

import { cutText, MAX_EQUATION_LENGTH, MAX_FOOTNOTE_LENGTH } from '@open-lms/contracts';
import { Node } from '@tiptap/core';
import type { Node as DocNode } from '@tiptap/pm/model';
import { NodeSelection, Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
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
      parseHTML: (element) => cutText(element.getAttribute(TEX) ?? '', MAX_EQUATION_LENGTH),
      renderHTML: ({ tex }) => ({ [TEX]: String(tex) }),
    },
  }),
  parseHTML: () => [{ tag: `span[${TEX}]` }],
  renderHTML: ({ HTMLAttributes }) => ['span', HTMLAttributes],
  renderText: ({ node }) => String(node.attrs.tex),
  addNodeView: () => ReactNodeViewRenderer(MathView),
});

const NOTE = 'data-note';

// Count the document, including the parts hidden inside closed fold-outs.
function numberNotes(doc: DocNode): DecorationSet {
  const marks: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === 'footnote') {
      const style = `--footnote-number: "${marks.length + 1}"`;
      marks.push(Decoration.node(pos, pos + node.nodeSize, { style }));
    }
  });
  return DecorationSet.create(doc, marks);
}

const noteNumbers = new Plugin<DecorationSet>({
  state: {
    init: (_options, state) => numberNotes(state.doc),
    apply: (tr, old) => (tr.docChanged ? numberNotes(tr.doc) : old),
  },
  props: {
    decorations(state) {
      return this.getState(state);
    },
  },
});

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
      parseHTML: (element) => cutText(element.getAttribute(NOTE) ?? '', MAX_FOOTNOTE_LENGTH),
      renderHTML: ({ text }) => ({ [NOTE]: String(text) }),
    },
  }),
  // Before the look of raised words, which is a `sup` too.
  parseHTML: () => [{ tag: `sup[${NOTE}]`, priority: 60 }],
  renderHTML: ({ HTMLAttributes }) => ['sup', HTMLAttributes],
  addNodeView: () => ReactNodeViewRenderer(FootnoteView),
  addProseMirrorPlugins: () => [noteNumbers],
});

/** The part among the words that is chosen by itself, and where it is. */
export function chosenPart({
  state: { selection },
}: Editor): { name: 'math' | 'footnote'; at: number } | null {
  const type = selection instanceof NodeSelection ? selection.node.type.name : null;
  return type === 'math' || type === 'footnote' ? { name: type, at: selection.from } : null;
}
