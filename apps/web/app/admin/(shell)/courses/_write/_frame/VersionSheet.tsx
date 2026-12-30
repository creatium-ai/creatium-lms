'use client';

import type { PageBlock, PageDoc } from '@open-lms/contracts';
import { Spinner } from '@open-lms/maker-ui';
import { useLayoutEffect, useRef } from 'react';
import { PageBody } from '../../../../../_page/PageBody';
import { pictureAt } from '../pages-client';
import { WRITE_COPY as C } from '../write-copy';
import { Preview } from './history-styles';
import { Heading, Paper } from './styles';
import { LoadFailure } from './VersionList';

// Show the name of embedded content without opening a player or another site.
function still(block: PageBlock): PageBlock {
  if (block.type !== 'video' && block.type !== 'embed') {
    return block;
  }
  const text = block.type === 'video' ? C.video : block.attrs.title;
  return { type: 'paragraph', content: [{ type: 'text', text }] };
}

interface Props {
  title: string;
  doc: PageDoc | 'loading' | 'failed';
  retry: () => void;
}

export function VersionSheet({ title, doc, retry }: Props) {
  const sheet = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // Nothing here does anything, so the Tab key does not stop at it.
    sheet.current?.querySelectorAll<HTMLElement>('a, input').forEach((one) => {
      one.tabIndex = -1;
    });
  }, [doc]);
  return (
    <Paper style={{ zoom: 'var(--sheet-zoom)' }}>
      <Preview
        ref={sheet}
        data-lesson-sheet
        onClickCapture={(event) => {
          if (event.target instanceof Element && event.target.closest('a, input')) {
            event.preventDefault();
          }
        }}
        onErrorCapture={({ target }) => {
          if (target instanceof HTMLImageElement) {
            target.closest('figure')?.setAttribute('hidden', '');
          }
        }}
      >
        {title.trim() && <Heading>{title}</Heading>}
        {doc === 'loading' && <Spinner size="lg" label={C.loading} />}
        {doc === 'failed' && <LoadFailure retry={retry} />}
        {typeof doc === 'object' && (
          <PageBody doc={{ ...doc, content: doc.content.map(still) }} pictureAt={pictureAt} />
        )}
      </Preview>
    </Paper>
  );
}
