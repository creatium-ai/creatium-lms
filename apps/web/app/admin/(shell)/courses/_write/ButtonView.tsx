'use client';

import type { ReactNodeViewProps } from '@tiptap/react';
import type { JSX } from 'react';
import { GoTo } from '../../../../_page/page-styles';
import { NodeField } from './NodeField';
import { Frame } from './NodeFrame';

export function ButtonView(view: ReactNodeViewProps): JSX.Element {
  const { label } = view.node.attrs as { label: string };
  return (
    <Frame
      view={view}
      printName={`${label} (${String(view.node.attrs.url)})`}
      field={
        <>
          <NodeField view={view} name="label" />
          <NodeField view={view} name="url" />
        </>
      }
    >
      <GoTo as="span">{label}</GoTo>
    </Frame>
  );
}
