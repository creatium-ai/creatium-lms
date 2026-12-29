'use client';

import { NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react';
import type { JSX, ReactNode } from 'react';
import { Chosen } from './node-styles';
import { WRITE_COPY as C } from './write-copy';
import { Quiet } from './write-styles';

interface FrameProps {
  view: ReactNodeViewProps;
  children: ReactNode;
  printName?: string;
  /** What more can be said about it once it is chosen. */
  field?: ReactNode;
  /** Where it stands beside the words, and how wide it is there. */
  beside?: { 'data-side'?: string; 'data-size'?: string };
}

/** A picture, a video or a button among the words. Chosen, it shows what can be done with it. */
export const Frame = ({ view, children, field, beside, printName }: FrameProps): JSX.Element => (
  <NodeViewWrapper
    as="figure"
    {...beside}
    data-chosen={view.selected || undefined}
    data-print-name={printName}
    data-drag-handle
  >
    {children}
    {view.selected ? (
      <Chosen data-edit-controls contentEditable={false}>
        {field}
        <Quiet type="button" onClick={view.deleteNode}>
          {C.remove}
        </Quiet>
      </Chosen>
    ) : null}
  </NodeViewWrapper>
);
