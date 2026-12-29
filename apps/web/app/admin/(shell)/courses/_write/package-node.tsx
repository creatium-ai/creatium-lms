'use client';

import { Node } from '@tiptap/core';
import { ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import type { JSX } from 'react';
import { Frame } from './NodeFrame';
import { PackageCard } from './node-styles';
import { ToolIcon } from './ToolIcon';
import { WRITE_COPY as C } from './write-copy';

const PackageView = (view: ReactNodeViewProps): JSX.Element => (
  <Frame view={view} printName={C.package}>
    <PackageCard>
      <ToolIcon name="package" />
      <b>{C.package}</b>
      <span>{C.packageHere}</span>
    </PackageCard>
  </Frame>
);

/**
 * Where the package of the lesson plays. Nothing pasted becomes one, as a copy of the words has no
 * package: it moves by dragging it.
 */
export const PagePackageNode = Node.create({
  name: 'package',
  group: 'block',
  atom: true,
  draggable: true,
  renderHTML: () => ['figure', { 'data-package': '' }],
  addNodeView: () => ReactNodeViewRenderer(PackageView),
});
