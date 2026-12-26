'use client';

import { Node } from '@tiptap/core';
import { ReactNodeViewRenderer, useEditorState, type ReactNodeViewProps } from '@tiptap/react';
import type { JSX } from 'react';
import { headingsOf } from '../../../../_page/headings';
import { PageContents } from '../../../../_page/PageContents';
import { cleanDoc } from './clean-doc';
import { Frame } from './NodeFrame';
import { Empty } from './node-styles';
import { WRITE_COPY as C } from './write-copy';

/** The list as it is now. Its links lead somewhere only for a learner. */
function ContentsView(view: ReactNodeViewProps): JSX.Element {
  const headings = useEditorState({
    editor: view.editor,
    selector: ({ editor }) => headingsOf(cleanDoc(editor.getJSON())),
  });
  return (
    <Frame view={view}>
      {headings.length > 0 ? (
        <div inert>
          <PageContents headings={headings} />
        </div>
      ) : (
        <Empty>{C.noHeadings}</Empty>
      )}
    </Frame>
  );
}

export const PageContentsNode = Node.create({
  name: 'contents',
  group: 'block',
  atom: true,
  draggable: true,
  parseHTML: () => [{ tag: 'figure[data-contents]' }],
  renderHTML: () => ['figure', { 'data-contents': '' }],
  addNodeView: () => ReactNodeViewRenderer(ContentsView),
});
