'use client';

import type { ReactNodeViewProps } from '@tiptap/react';
import { MAX_PICTURE_TEXT_LENGTH, PICTURE_SIZES, type PictureSize } from '@open-lms/contracts';
import type { JSX } from 'react';
import { Caption, Picture } from '../../../../_page/page-styles';
import { Frame } from './NodeFrame';
import { pictureAt } from './pages-client';
import { SizeChoice } from './SizeChoice';
import { WRITE_COPY as C } from './write-copy';
import { Field } from './write-styles';

interface Attrs {
  pictureId: string;
  alt: string;
  caption: string;
  size: PictureSize;
}

/** A picture on the page. Chosen, it asks for the words under it, for its size and what it shows. */
export function PictureView(view: ReactNodeViewProps): JSX.Element {
  const { pictureId, alt, caption, size } = view.node.attrs as Attrs;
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
      <SizeChoice
        label={C.size}
        names={PICTURE_SIZES}
        chosen={size}
        onChoose={(next) => view.updateAttributes({ size: next })}
      />
    </>
  );
  return (
    <Frame view={view} field={field}>
      <Picture src={pictureAt(pictureId)} alt={alt} data-size={size} draggable={false} />
      {caption && !view.selected ? <Caption>{caption}</Caption> : null}
    </Frame>
  );
}
