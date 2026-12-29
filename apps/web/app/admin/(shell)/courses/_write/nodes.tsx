'use client';

import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import { PICTURE_SIDES, PICTURE_SIZES } from '@open-lms/contracts';
import type { JSX } from 'react';
import { PageVideo } from '../../../../_page/PageVideo';
import { linkOf, videoOf } from './addresses';
import { ButtonView } from './ButtonView';
import { Frame } from './NodeFrame';
import { PictureView } from './PictureView';

const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const PICTURE = 'data-picture';
const VIDEO = 'data-video';
const BUTTON = 'data-button';

const VideoView = (view: ReactNodeViewProps): JSX.Element => (
  <Frame view={view} printName={String(view.node.attrs.url)}>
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
    decorative: {
      default: false,
      parseHTML: (element) => element.getAttribute('data-decorative') === 'true',
      renderHTML: ({ decorative }) => (decorative === true ? { 'data-decorative': 'true' } : {}),
    },
    caption: {
      default: '',
      parseHTML: (element) => element.getAttribute('data-caption') ?? '',
      renderHTML: ({ caption }) => ({ 'data-caption': String(caption) }),
    },
    size: {
      default: 'full',
      parseHTML: (element) =>
        PICTURE_SIZES.find((size) => size === element.getAttribute('data-size')) ?? 'full',
      renderHTML: ({ size }) => ({ 'data-size': String(size) }),
    },
    side: {
      default: null,
      parseHTML: (element) =>
        PICTURE_SIDES.find((side) => side === element.getAttribute('data-side')) ?? null,
      renderHTML: ({ side }) => (side ? { 'data-side': String(side) } : {}),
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

export const PageButtonNode = Node.create({
  name: 'button',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({
    label: {
      default: '',
      parseHTML: (element) => element.getAttribute('data-label') ?? '',
      renderHTML: ({ label }) => ({ 'data-label': String(label) }),
    },
    url: {
      default: '',
      parseHTML: (element) => linkOf(element.getAttribute(BUTTON) ?? ''),
      renderHTML: ({ url }) => ({ [BUTTON]: String(url) }),
    },
  }),
  parseHTML: () => [readFrom(BUTTON, linkOf)],
  renderHTML: ({ HTMLAttributes }) => ['figure', mergeAttributes(HTMLAttributes)],
  addNodeView: () => ReactNodeViewRenderer(ButtonView),
});

/** A box that stands out. It holds lines and lists, and nothing that is a box itself. */
export const PageNoteNode = Node.create({
  name: 'note',
  group: 'block',
  content: '(paragraph | bulletList | orderedList | taskList)+',
  defining: true,
  parseHTML: () => [{ tag: 'aside' }],
  renderHTML: () => ['aside', 0],
});
