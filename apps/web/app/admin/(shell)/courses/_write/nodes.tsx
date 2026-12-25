'use client';

import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import { MAX_PICTURE_TEXT_LENGTH } from '@open-lms/contracts';
import type { JSX, ReactNode } from 'react';
import { Picture } from '../../../../_page/page-styles';
import { PageVideo } from '../../../../_page/PageVideo';
import { videoOf } from './addresses';
import { pictureAt } from './pages-client';
import { WRITE_COPY as C } from './write-copy';
import * as S from './write-styles';

const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const PICTURE = 'data-picture';
const VIDEO = 'data-video';

interface FrameProps {
  view: ReactNodeViewProps;
  children: ReactNode;
  /** What more can be said about it once it is chosen. */
  field?: ReactNode;
}

/** A picture or a video among the words. Chosen, it shows what can be done with it. */
const Frame = ({ view, children, field }: FrameProps): JSX.Element => (
  <NodeViewWrapper as="figure" data-chosen={view.selected || undefined} data-drag-handle>
    {children}
    {view.selected ? (
      <S.Chosen contentEditable={false}>
        {field}
        <S.Quiet type="button" onClick={view.deleteNode}>
          {C.remove}
        </S.Quiet>
      </S.Chosen>
    ) : null}
  </NodeViewWrapper>
);

function PictureView(view: ReactNodeViewProps): JSX.Element {
  const { pictureId, alt } = view.node.attrs as { pictureId: string; alt: string };
  const field = (
    <S.Field
      aria-label={C.describe}
      placeholder={C.describe}
      maxLength={MAX_PICTURE_TEXT_LENGTH}
      defaultValue={alt}
      onChange={(event) => view.updateAttributes({ alt: event.target.value })}
    />
  );
  return (
    <Frame view={view} field={field}>
      <Picture src={pictureAt(pictureId)} alt={alt} draggable={false} />
    </Frame>
  );
}

const VideoView = (view: ReactNodeViewProps): JSX.Element => (
  <Frame view={view}>
    <PageVideo url={String(view.node.attrs.url)} isStill />
  </Frame>
);

const readFrom = (attribute: string, take: (value: string) => string | null) => ({
  tag: `figure[${attribute}]`,
  getAttrs: (element: HTMLElement) => (take(element.getAttribute(attribute) ?? '') ? null : false),
});

/** A picture kept in the LMS, by its id. One from another page is not taken over in a paste. */
export const PagePicture = Node.create({
  name: 'image',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({
    pictureId: {
      default: '',
      parseHTML: (element) => element.getAttribute(PICTURE),
      renderHTML: ({ pictureId }) => ({ [PICTURE]: String(pictureId) }),
    },
    alt: {
      default: '',
      parseHTML: (element) => element.getAttribute('data-alt') ?? '',
      renderHTML: ({ alt }) => ({ 'data-alt': String(alt) }),
    },
  }),
  parseHTML: () => [readFrom(PICTURE, (id) => (ID.test(id) ? id : null))],
  renderHTML: ({ HTMLAttributes }) => ['figure', mergeAttributes(HTMLAttributes)],
  addNodeView: () => ReactNodeViewRenderer(PictureView),
});

export const PageVideoNode = Node.create({
  name: 'video',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({
    url: {
      default: '',
      parseHTML: (element) => videoOf(element.getAttribute(VIDEO) ?? ''),
      renderHTML: ({ url }) => ({ [VIDEO]: String(url) }),
    },
  }),
  parseHTML: () => [readFrom(VIDEO, videoOf)],
  renderHTML: ({ HTMLAttributes }) => ['figure', mergeAttributes(HTMLAttributes)],
  addNodeView: () => ReactNodeViewRenderer(VideoView),
});
