'use client';

import { styled } from '@mui/material/styles';
import { CheckIcon } from '@open-lms/maker-ui';
import { useId, useState, type JSX } from 'react';

const COPY = {
  title: 'After this course you can',
  all: 'Show all',
  fewer: 'Show fewer',
} as const;
/** How many a phone shows before "Show all". A wider screen has room for every one. */
const FIRST = 3;
const FROM_TABLET = '@media (width >= 700px)';
const WORDS_TONE = 'var(--teal, var(--ink))';

/** Light teal glass. A theme that puts everything on one card of its own takes the box away. */
const Root = styled('section')({
  minWidth: 0,
  padding: 'var(--outcomes-space, 18px)',
  background:
    'var(--outcomes-fill, linear-gradient(140deg, color-mix(in srgb, var(--teal) 9%, rgb(255 255 255 / 70%)), color-mix(in srgb, var(--teal) 5%, rgb(255 255 255 / 45%))))',
  border: 'var(--outcomes-edge, 1px solid rgb(255 255 255 / 80%))',
  borderRadius: 'var(--corner)',
  [FROM_TABLET]: { padding: 'var(--outcomes-space, 26px 28px)' },
  '& h2': {
    margin: 0,
    color: WORDS_TONE,
    fontSize: 18,
    fontWeight: 500,
    lineHeight: '24px',
    letterSpacing: '-0.025em',
  },
});

const List = styled('ul')({
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))',
  gap: '10px 28px',
  margin: '12px 0 0',
  padding: 0,
  listStyle: 'none',
  '& > li': {
    display: 'flex',
    gap: 10,
    alignItems: 'flex-start',
    minWidth: 0,
    color: 'var(--ink)',
    fontSize: 15,
    lineHeight: '22px',
  },
  '& > li > i': {
    display: 'grid',
    flex: 'none',
    placeItems: 'center',
    width: 20,
    height: 20,
    marginTop: 1,
    color: WORDS_TONE,
    background: 'var(--gold-tint, rgb(255 255 255 / 18%))',
    borderRadius: '50%',
  },
  '& > li > span': { minWidth: 0, overflowWrap: 'anywhere' },
  '@media (width < 700px)': { '& > li[data-more]': { display: 'none' } },
});

const ShowAll = styled('button')({
  minHeight: 44,
  margin: '0 0 -12px 30px',
  color: WORDS_TONE,
  fontSize: 14,
  fontWeight: 500,
  [FROM_TABLET]: { display: 'none' },
});

export interface OutcomesProps {
  /** One line each. Without any there is nothing to say, and nothing is drawn. */
  objectives: readonly string[] | undefined;
  className?: string;
}

/** What the learner can do after the course, in the words its author gave. */
export function Outcomes({ objectives = [], className }: OutcomesProps): JSX.Element | null {
  const id = useId();
  const [all, setAll] = useState(false);
  if (objectives.length === 0) {
    return null;
  }
  return (
    <Root className={className} aria-labelledby={id}>
      <h2 id={id}>{COPY.title}</h2>
      <List id={`${id}-list`}>
        {objectives.map((objective, index) => (
          <li key={index} data-more={(!all && index >= FIRST) || undefined}>
            <i>
              <CheckIcon size={12} />
            </i>
            <span>{objective}</span>
          </li>
        ))}
      </List>
      {objectives.length > FIRST ? (
        <ShowAll
          type="button"
          aria-expanded={all}
          aria-controls={`${id}-list`}
          onClick={() => setAll(!all)}
        >
          {all ? COPY.fewer : COPY.all}
        </ShowAll>
      ) : null}
    </Root>
  );
}
