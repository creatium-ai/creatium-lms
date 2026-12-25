'use client';

import type { ReactNodeViewProps } from '@tiptap/react';
import {
  MAX_PICTURE_TEXT_LENGTH,
  PICTURE_SIZES,
  type PictureSide,
  type PictureSize,
} from '@open-lms/contracts';
import type { JSX } from 'react';
import { Caption, Picture } from '../../../../_page/page-styles';
import { Frame } from './NodeFrame';
import { Sizes as SizeRow } from './node-styles';
import { pictureAt } from './pages-client';
import { WRITE_COPY as C } from './write-copy';
import { Field } from './write-styles';

interface Attrs {
  pictureId: string;
  alt: string;
  caption: string;
  size: PictureSize;
  side: PictureSide | null;
}

const Sizes = ({ size, onSize }: { size: PictureSize; onSize: (size: PictureSize) => void }) => (
  <SizeRow role="group" aria-label={C.size}>
    {PICTURE_SIZES.map((name) => (
      <button key={name} type="button" aria-pressed={name === size} onClick={() => onSize(name)}>
        {C[name]}
      </button>
    ))}
  </SizeRow>
);

const SIDES = [
  { side: 'start', label: C.left },
  { side: null, label: C.middle },
  { side: 'end', label: C.right },
] as const;

interface SidesProps {
  side: PictureSide | null;
  onSide: (side: PictureSide | null) => void;
}
const Sides = ({ side, onSide }: SidesProps): JSX.Element => (
  <SizeRow role="group" aria-label={C.position}>
    {SIDES.map(({ side: one, label }) => (
      <button key={label} type="button" aria-pressed={one === side} onClick={() => onSide(one)}>
        {label}
      </button>
    ))}
  </SizeRow>
);

/** A picture on the page. Chosen, it asks for the words under it, for its size and what it shows. */
export function PictureView(view: ReactNodeViewProps): JSX.Element {
  const { pictureId, alt, caption, size, side } = view.node.attrs as Attrs;
  // As wide as the page, it has no room for words beside it.
  const place = (next: PictureSide | null) =>
    view.updateAttributes({ side: next, ...(next && size === 'full' && { size: 'medium' }) });
  const resize = (next: PictureSize) =>
    view.updateAttributes({ size: next, ...(next === 'full' && { side: null }) });
  const text = (name: 'caption' | 'describe', value: string, key: 'caption' | 'alt') => (
    <Field
      aria-label={C[name]}
      placeholder={C[name]}
      maxLength={MAX_PICTURE_TEXT_LENGTH}
      defaultValue={value}
      onChange={(event) => view.updateAttributes({ [key]: event.target.value })}
    />
  );
  const field = (
    <>
      {text('caption', caption, 'caption')}
      {text('describe', alt, 'alt')}
      <Sizes size={size} onSize={resize} />
      <Sides side={side} onSide={place} />
    </>
  );
  return (
    <Frame
      view={view}
      field={field}
      beside={side ? { 'data-side': side, 'data-size': size } : undefined}
    >
      <Picture src={pictureAt(pictureId)} alt={alt} data-size={size} draggable={false} />
      {caption && !view.selected ? <Caption>{caption}</Caption> : null}
    </Frame>
  );
}
