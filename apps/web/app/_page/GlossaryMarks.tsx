'use client';

import { styled } from '@mui/material/styles';
import type { GlossaryTerm } from '@open-lms/contracts';
import { createContext, Fragment, useContext, useState, type JSX, type ReactNode } from 'react';
import type { Piece, TermPlaces } from './term-places';

/** What the course around a page explains. Without it nothing is marked. */
const Terms = createContext<readonly GlossaryTerm[]>([]);
export const useTerms = (): readonly GlossaryTerm[] => useContext(Terms);

export const TermsFrom = (props: {
  terms: readonly GlossaryTerm[];
  children: ReactNode;
}): JSX.Element => <Terms value={props.terms}>{props.children}</Terms>;

/** Where the terms stand in the page that is drawn. */
export const PlacesHere = createContext<TermPlaces>(new Map());

/** A thin dotted line under the word, and nothing else: the words stay as easy to read. */
const Word = styled('button')(({ theme }) => ({
  display: 'inline',
  padding: 0,
  border: 0,
  background: 'none',
  color: 'inherit',
  font: 'inherit',
  letterSpacing: 'inherit',
  textAlign: 'start',
  textDecoration: 'underline dotted 1px',
  textUnderlineOffset: '0.25em',
  userSelect: 'text',
  cursor: 'pointer',
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
}));
const Meaning = styled('span')(({ theme }) => ({
  color: `var(--ink-soft, ${theme.maker.text.secondary})`,
  overflowWrap: 'anywhere',
}));

/** Pressed, it says what the word means right after it, also on a phone and to a screen reader. */
function Mark({ words, term }: Exclude<Piece, string>): JSX.Element {
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <Word type="button" data-term aria-expanded={isOpen} onClick={() => setOpen(!isOpen)}>
        {words}
      </Word>
      {isOpen ? <Meaning role="note"> ({term.meaning})</Meaning> : null}
    </>
  );
}

/** The words of one part of the page, with a mark where a term is said first. */
export function MarkedText({ part }: { part: { text: string } }): JSX.Element {
  const pieces = useContext(PlacesHere).get(part) ?? [part.text];
  return (
    <>
      {pieces.map((piece, at) => (
        <Fragment key={at}>{typeof piece === 'string' ? piece : <Mark {...piece} />}</Fragment>
      ))}
    </>
  );
}
