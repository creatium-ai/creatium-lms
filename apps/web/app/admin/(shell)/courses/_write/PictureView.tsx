'use client';

import type { ReactNodeViewProps } from '@tiptap/react';
import {
  MAX_PICTURE_TEXT_LENGTH,
  PICTURE_SIZES,
  type PictureSide,
  type PictureSize,
} from '@open-lms/contracts';
import { Checkbox } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { Caption, Picture } from '../../../../_page/page-styles';
import { Frame } from './NodeFrame';
import { Sizes as SizeRow } from './node-styles';
import { pictureAt } from './pages-client';
import { SizeChoice } from './SizeChoice';
import { WRITE_COPY as C } from './write-copy';
import { Field } from './write-styles';

interface Attrs {
  pictureId: string;
  alt: string;
  decorative: boolean;
  caption: string;
  size: PictureSize;
  side: PictureSide | null;
}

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

function pictureFields(view: ReactNodeViewProps, attrs: Attrs): JSX.Element {
  const { alt, decorative, caption, size, side } = attrs;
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
  return (
    <>
      {text('caption', caption, 'caption')}
      {!decorative && text('describe', alt, 'alt')}
      <Checkbox
        label={C.decorative}
        checked={decorative}
        onChange={(checked) => view.updateAttributes({ decorative: checked })}
      />
      <SizeChoice label={C.size} names={PICTURE_SIZES} chosen={size} onChoose={resize} />
      <Sides side={side} onSide={place} />
    </>
  );
}

/** A selected picture offers controls for its caption, description, size and position. */
export function PictureView(view: ReactNodeViewProps): JSX.Element {
  const attrs = view.node.attrs as Attrs;
  const { pictureId, alt, decorative, caption, size, side } = attrs;
  return (
    <Frame
      view={view}
      field={pictureFields(view, attrs)}
      beside={side ? { 'data-side': side, 'data-size': size } : undefined}
    >
      <Picture
        src={pictureAt(pictureId)}
        alt={decorative ? '' : alt}
        data-size={size}
        draggable={false}
      />
      {caption ? <Caption hidden={view.selected}>{caption}</Caption> : null}
    </Frame>
  );
}
