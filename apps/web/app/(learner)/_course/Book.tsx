'use client';

import { Nav, Turns, Heading } from './book-styles';
import { chaptersOf, hasRoutes, numbered, type PageDoc } from '@open-lms/contracts';
import { useEffect, useState, type JSX, type ReactNode } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from '@open-lms/maker-ui';
import { PageBody } from '../../_page/PageBody';
import { usePrinting } from '../../_page/use-printing';
import { turnBy } from './book-keys';
import { BranchingPage } from './BranchingPage';
import { useChapterAddress } from './use-chapter-address';

/** With more chapters, an open list takes the place of the words. */
const LONGEST_OPEN = 8;
const phone = () => window.matchMedia?.('(max-width: 600px)').matches;
type Entries = ReturnType<typeof numbered>;

function useChapter(entries: Entries) {
  const { at, current, heading, open } = useChapterAddress(entries);
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const step = turnBy(event);
      const next = entries[at + step];
      if (step && next) {
        event.preventDefault();
        open(next.id);
      }
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  });
  return { at, current, heading, open };
}

interface Props {
  doc: PageDoc;
  pictureAt: (id: string) => string;
  children: ReactNode;
  /** The reader of a branching page came to an ending. */
  onEnd?: () => void;
}
const label = ({ number, title }: Entries[number]) => number + ' ' + title;

function Contents({
  entries,
  at,
  open,
}: {
  entries: Entries;
  at: number;
  open: (id: string) => void;
}): JSX.Element {
  const [expanded] = useState(() => !phone() && entries.length <= LONGEST_OPEN);
  return (
    <Nav aria-label="Book contents">
      <details open={expanded}>
        <summary>Contents</summary>
        {entries.map((entry, i) => (
          <button
            type="button"
            key={entry.id}
            aria-current={i === at ? 'page' : undefined}
            style={{ paddingInlineStart: entry.level === 2 ? 32 : 10 }}
            onClick={(event) => {
              if (phone()) {
                event.currentTarget.closest('details')?.removeAttribute('open');
              }
              open(entry.id);
            }}
          >
            {label(entry)}
          </button>
        ))}
      </details>
      <small>Use the left arrow for the previous chapter and the right arrow for the next.</small>
    </Nav>
  );
}

/** Printing shows every chapter, in the order of the author. */
export function Book({ doc, pictureAt, children, onEnd }: Props): JSX.Element {
  const chapters = chaptersOf(doc);
  const printing = usePrinting();
  if (printing) {
    return <PageBody doc={doc} pictureAt={pictureAt} pictureLoading="eager" />;
  }
  return hasRoutes(chapters) ? (
    <BranchingPage {...{ chapters, pictureAt, children, onEnd }} />
  ) : (
    <InOrder {...{ pictureAt, children }} entries={numbered(chapters)} />
  );
}

type InOrderProps = Pick<Props, 'pictureAt' | 'children'> & { entries: Entries };

function InOrder({ entries, pictureAt, children }: InOrderProps): JSX.Element {
  const { at, current, heading, open } = useChapter(entries);
  const before = entries[at - 1];
  const after = entries[at + 1];
  return (
    <>
      <Contents entries={entries} at={at} open={open} />

      <Heading ref={heading} tabIndex={-1}>
        {label(current)}
      </Heading>
      <PageBody
        key={current.id}
        doc={{ type: 'doc', content: current.content }}
        pictureAt={pictureAt}
      />
      <Turns aria-label="Turn pages">
        {before && (
          <button type="button" onClick={() => open(before.id)}>
            <ChevronLeftIcon />
            <span>Previous: {label(before)}</span>
          </button>
        )}
        {after && (
          <button data-next="" type="button" onClick={() => open(after.id)}>
            <span>Next: {label(after)}</span>
            <ChevronRightIcon />
          </button>
        )}
      </Turns>
      {!after && children}
    </>
  );
}
