'use client';

import { styled } from '@mui/material/styles';
import { CheckIcon } from '@open-lms/maker-ui';
import { useId, useState, type JSX } from 'react';
import { TEAL } from './tones';

const COPY = {
  title: 'After this course you can',
  all: 'Show all',
  fewer: 'Show fewer',
} as const;
/** How many a phone shows before "Show all". A wider screen has room for every one. */
const FIRST = 3;
const FROM_TABLET = '@media (width >= 700px)';

/** Light teal glass, in a theme that asks for it. The Room theme does not, and shows none of this. */
const Root = styled('section')({
  display: 'var(--outcomes, none)',
  minWidth: 0,
  padding: 18,
  background:
    'var(--outcomes-ground, linear-gradient(140deg, color-mix(in srgb, var(--teal) 9%, rgb(255 255 255 / 70%)), color-mix(in srgb, var(--teal) 5%, rgb(255 255 255 / 45%))))',
  border: '1px solid var(--outcomes-edge, rgb(255 255 255 / 80%))',
  borderRadius: 'var(--outcomes-corner, var(--corner))',
  [FROM_TABLET]: { padding: '22px 24px 24px' },
  '& h2': {
    margin: 0,
    color: TEAL,
    fontSize: 20,
    fontWeight: 500,
    lineHeight: '26px',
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
    fontSize: 16,
    lineHeight: '22px',
  },
  '& > li > i': {
    display: 'grid',
    flex: 'none',
    placeItems: 'center',
    width: 20,
    height: 20,
    marginTop: 1,
    color: TEAL,
    background: 'var(--gold-tint)',
    borderRadius: '50%',
  },
  '& > li > span': { minWidth: 0, overflowWrap: 'anywhere' },
  '@media (width < 700px)': { '& > li[data-more]': { display: 'none' } },
});

const ShowAll = styled('button')({
  minHeight: 44,
  margin: '0 0 -12px 30px',
  color: TEAL,
  fontSize: 14,
  fontWeight: 500,
  [FROM_TABLET]: { display: 'none' },
});

export interface OutcomesProps {
  /** One line each. Without any there is nothing to say, and nothing is drawn. */
  objectives: readonly string[] | undefined;
}

/** What the learner can do after the course, in the words its author gave. */
export function Outcomes({ objectives = [] }: OutcomesProps): JSX.Element | null {
  const id = useId();
  const [all, setAll] = useState(false);
  if (objectives.length === 0) {
    return null;
  }
  return (
    <Root aria-labelledby={id}>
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
