'use client';

import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import { EMBED_HEIGHTS, MAX_EMBED_TITLE_LENGTH, type PageEmbed } from '@open-lms/contracts';
import type { JSX } from 'react';
import { EmbedHere } from '../../../../_page/EmbedHere';
import { embedOf } from './addresses';
import { Frame } from './NodeFrame';
import { SizeChoice } from './SizeChoice';
import { WRITE_COPY as C } from './write-copy';
import { Field } from './write-styles';

const EMBED = 'data-embed';

/** Another site on the page. Chosen, it asks for its name, which is read aloud, and its height. */
function EmbedView(view: ReactNodeViewProps): JSX.Element {
  const attrs = view.node.attrs as PageEmbed['attrs'];
  const field = (
    <>
      <Field
        aria-label={C.embedName}
        placeholder={C.embedName}
        maxLength={MAX_EMBED_TITLE_LENGTH}
        defaultValue={attrs.title}
        onChange={({ target }) =>
          target.value.trim() ? view.updateAttributes({ title: target.value }) : undefined
        }
      />
      <SizeChoice
        label={C.height}
        names={EMBED_HEIGHTS}
        chosen={attrs.height ?? 'medium'}
        onChoose={(height) => view.updateAttributes({ height })}
      />
    </>
  );
  return (
    <Frame view={view} field={field}>
      <EmbedHere {...attrs} isStill />
    </Frame>
  );
}

export const PageEmbedNode = Node.create({
  name: 'embed',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({
    url: {
      default: '',
      parseHTML: (element) => embedOf(element.getAttribute(EMBED) ?? ''),
      renderHTML: ({ url }) => ({ [EMBED]: String(url) }),
    },
    title: {
      default: '',
      parseHTML: (element) => element.getAttribute('data-title') ?? '',
      renderHTML: ({ title }) => ({ 'data-title': String(title) }),
    },
    height: {
      default: 'medium',
      parseHTML: (element) =>
        EMBED_HEIGHTS.find((name) => name === element.getAttribute('data-height')) ?? 'medium',
      renderHTML: ({ height }) => ({ 'data-height': String(height) }),
    },
  }),
  parseHTML: () => [
    {
      tag: `figure[${EMBED}]`,
      getAttrs: (element) => (embedOf(element.getAttribute(EMBED) ?? '') ? null : false),
    },
  ],
  renderHTML: ({ HTMLAttributes }) => ['figure', mergeAttributes(HTMLAttributes)],
  addNodeView: () => ReactNodeViewRenderer(EmbedView),
});
