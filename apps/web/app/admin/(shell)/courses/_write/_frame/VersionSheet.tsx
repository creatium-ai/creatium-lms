'use client';

import type { PageBlock, PageDoc } from '@open-lms/contracts';
import { Spinner } from '@open-lms/maker-ui';
import { useLayoutEffect, useRef } from 'react';
import { PageBody } from '../../../../../_page/PageBody';
import { pictureAt } from '../pages-client';
import { WRITE_COPY as C } from '../write-copy';
import { VERSION_COPY } from '../../_copy/course-page';
import { Quiet } from '../write-styles';
import { Choice, Preview } from './history-styles';
import { Heading, Paper } from './styles';
import { VersionChanges } from './VersionChanges';
import { LoadFailure } from './VersionList';

// Show the name of embedded content without opening a player or another site.
function still(block: PageBlock): PageBlock {
  if (block.type !== 'video' && block.type !== 'embed') {
    return block;
  }
  const text = block.type === 'video' ? C.video : block.attrs.title;
  return { type: 'paragraph', content: [{ type: 'text', text }] };
}

/** Of a piece of the page, the contents would leave out the rest. */
const stillOfPiece = (block: PageBlock): PageBlock =>
  block.type === 'contents'
    ? { type: 'paragraph', content: [{ type: 'text', text: C.contents }] }
    : still(block);

/** An earlier version beside the page as it is, for as long as someone wants to see both. */
export interface Compare {
  now: PageDoc;
  isOn: boolean;
  toggle: () => void;
}

function Words({ doc, compare }: { doc: PageDoc; compare: Compare | null }) {
  return compare?.isOn ? (
    <VersionChanges version={doc} now={compare.now} still={stillOfPiece} />
  ) : (
    <PageBody doc={{ ...doc, content: doc.content.map(still) }} pictureAt={pictureAt} />
  );
}

interface Props {
  title: string;
  doc: PageDoc | 'loading' | 'failed';
  retry: () => void;
  /** Null for the page as it is. */
  compare: Compare | null;
}

export function VersionSheet({ title, doc, retry, compare }: Props) {
  const sheet = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // Nothing here does anything, so the Tab key does not stop at it.
    sheet.current?.querySelectorAll<HTMLElement>('a, input').forEach((one) => {
      one.tabIndex = -1;
    });
  }, [doc, compare?.isOn]);
  return (
    <Paper style={{ zoom: 'var(--sheet-zoom)' }}>
      {compare && (
        <Choice>
          <Quiet type="button" onClick={compare.toggle}>
            {compare.isOn ? VERSION_COPY.compared : VERSION_COPY.compare}
          </Quiet>
        </Choice>
      )}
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
        {typeof doc === 'object' && <Words doc={doc} compare={compare} />}
      </Preview>
    </Paper>
  );
}
