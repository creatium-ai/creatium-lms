'use client';

import { Nav, Turns, Heading } from './book-styles';
import { chaptersOf, numbered, type PageDoc } from '@open-lms/contracts';
import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from '@open-lms/maker-ui';
import { flushSync } from 'react-dom';
import { PageBody } from '../../_page/PageBody';
import { turnBy } from './book-keys';

const phone = () => window.matchMedia?.('(max-width: 600px)').matches;
type Entries = ReturnType<typeof numbered>;
const fromAddress = () => new URLSearchParams(window.location.search).get('chapter');

function useHeading(id: string) {
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef(id);
  useEffect(() => {
    if (previous.current !== id) {
      previous.current = id;
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView?.({ block: 'start' });
    }
  }, [id]);
  return heading;
}

function useChapter(entries: Entries) {
  const [id, setId] = useState(fromAddress);
  const at = Math.max(
    0,
    entries.findIndex((entry) => entry.id === id),
  );
  const current = entries[at]!;
  const heading = useHeading(current.id);
  const open = (next: string) => {
    if (next === current.id) {
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set('chapter', next);
    url.hash = '';
    window.history.pushState(null, '', url);
    setId(next);
  };

  // The router can render during popstate. Keep listening through that render.
  useEffect(() => {
    const back = () => setId(fromAddress());
    window.addEventListener('popstate', back, true);
    return () => window.removeEventListener('popstate', back, true);
  }, []);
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
  const [expanded] = useState(() => !phone());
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
// Mount the other chapters only for print. Reading one must not load every embed.
function usePrinting() {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);
  return printing;
}

export function Book({ doc, pictureAt, children }: Props): JSX.Element {
  const entries = numbered(chaptersOf(doc));
  const { at, current, heading, open } = useChapter(entries);
  const printing = usePrinting();
  if (printing) {
    return <PageBody doc={doc} pictureAt={pictureAt} pictureLoading="eager" />;
  }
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
