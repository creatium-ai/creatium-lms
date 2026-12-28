'use client';

import { styled } from '@mui/material/styles';
import { chaptersOf, numbered, type PageDoc } from '@open-lms/contracts';
import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react';
import { VisuallyHidden } from '../../admin/_ui/parts';
import { PageBody } from '../../_page/PageBody';
import { turnBy } from './book-keys';

const Nav = styled('nav')(({ theme }) => ({
  color: theme.maker.text.primary,
  '& button, & summary': {
    display: 'block',
    width: '100%',
    minHeight: 44,
    textAlign: 'start',
    font: 'inherit',
    color: 'inherit',
    cursor: 'pointer',
    border: 0,
    background: 'transparent',
    padding: '8px 10px',
    overflowWrap: 'anywhere',
    borderRadius: 8,
    '&:focus-visible': { outline: '2px solid ' + theme.maker.border.focused },
    '&:hover, &[aria-current]': {
      background: theme.maker.surface.overlay,
      textDecoration: 'underline',
    },
  },
  '& [aria-current]': { fontWeight: 700 },
  '& summary': { display: 'list-item', boxSizing: 'border-box' },
  '& small': { display: 'block', marginBlock: 12 },
  '@media print': { display: 'none' },
}));
const Heading = styled('h2')({ overflowWrap: 'anywhere', scrollMarginBlockStart: 96 });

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
  const [expanded, setExpanded] = useState(
    () => !window.matchMedia?.('(max-width: 600px)').matches,
  );
  return (
    <Nav aria-label="Book contents">
      <details open={expanded} onToggle={(event) => setExpanded(event.currentTarget.open)}>
        <summary>Contents</summary>
        {entries.map((entry, i) => (
          <button
            type="button"
            key={entry.id}
            aria-current={i === at ? 'page' : undefined}
            style={{ paddingInlineStart: entry.level === 2 ? 32 : 10 }}
            onClick={() => open(entry.id)}
          >
            {label(entry)}
          </button>
        ))}
      </details>
      <small>Use the left arrow for the previous chapter and the right arrow for the next.</small>
    </Nav>
  );
}
export function Book({ doc, pictureAt, children }: Props): JSX.Element {
  const entries = numbered(chaptersOf(doc));
  const { at, current, heading, open } = useChapter(entries);
  const before = entries[at - 1];
  const after = entries[at + 1];
  return (
    <>
      <Contents entries={entries} at={at} open={open} />
      <VisuallyHidden role="status">{label(current)}</VisuallyHidden>
      <Heading ref={heading} tabIndex={-1}>
        {label(current)}
      </Heading>
      <PageBody
        key={current.id}
        doc={{ type: 'doc', content: current.content }}
        pictureAt={pictureAt}
      />
      <Nav aria-label="Turn pages">
        {before && (
          <button type="button" onClick={() => open(before.id)}>
            Previous: {label(before)}
          </button>
        )}
        {after && (
          <button type="button" onClick={() => open(after.id)}>
            Next: {label(after)}
          </button>
        )}
      </Nav>
      {!after && children}
    </>
  );
}
