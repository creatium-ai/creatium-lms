'use client';

import { NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react';
import type { JSX, ReactNode } from 'react';
import { Chosen } from './node-styles';
import { WRITE_COPY as C } from './write-copy';
import { Quiet } from './write-styles';

interface FrameProps {
  view: ReactNodeViewProps;
  children: ReactNode;
  /** What more can be said about it once it is chosen. */
  field?: ReactNode;
}

/** A picture, a video or a button among the words. Chosen, it shows what can be done with it. */
export const Frame = ({ view, children, field }: FrameProps): JSX.Element => (
  <NodeViewWrapper as="figure" data-chosen={view.selected || undefined} data-drag-handle>
    {children}
    {view.selected ? (
      <Chosen contentEditable={false}>
        {field}
        <Quiet type="button" onClick={view.deleteNode}>
          {C.remove}
        </Quiet>
      </Chosen>
    ) : null}
  </NodeViewWrapper>
);
