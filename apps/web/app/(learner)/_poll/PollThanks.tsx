'use client';

import type { MyPoll, PollContent, PollResults } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { percentOf, shareOf } from '../../_poll/share';
import { answeredText, POLL_COPY as C } from './copy';
import * as S from './styles';

interface PollThanksProps {
  content: PollContent;
  mine: MyPoll;
  onChange: () => void;
}

type ShownProps = Omit<PollThanksProps, 'onChange'>;

const Yours = (): JSX.Element => <S.Yours>{C.yours}</S.Yours>;

/** How everyone answered, with a bar for each answer. */
function Results({ content, mine, results }: ShownProps & { results: PollResults }): JSX.Element {
  return (
    <>
      <S.Bars>
        {content.options.map(({ id, text }) => (
          <div key={id}>
            <dt>
              {text} {mine.optionIds.includes(id) ? <Yours /> : null}
            </dt>
            <dd>{percentOf(results, id)}</dd>
            <S.Bar value={shareOf(results, id)} />
          </div>
        ))}
      </S.Bars>
      <S.Quiet>
        {answeredText(results.answered)} {content.withNames ? null : C.together}
      </S.Quiet>
    </>
  );
}

/** Only what the learner picked, for a poll that keeps its results to itself. */
const Picked = ({ content, mine }: ShownProps): JSX.Element => (
  <S.Picked>
    {content.options
      .filter(({ id }) => mine.optionIds.includes(id))
      .map(({ id, text }) => (
        <li key={id}>
          {text} <Yours />
        </li>
      ))}
  </S.Picked>
);

/** Why there are no bars where the poll has them. Only an author who looks gets no results at all. */
function whyNone({ results }: MyPoll, { showResults }: PollContent): string | null {
  if (showResults === 'never') {
    return null;
  }
  return results === null ? C.inPreview : C.tooFew;
}

/** After the answer is in: thanks, the results where they are shown, and a way to change it. */
export function PollThanks({ content, mine, onChange }: PollThanksProps): JSX.Element {
  const results = mine.results?.answered ? mine.results : null;
  const why = results ? null : whyNone(mine, content);
  return (
    <S.Form as="div">
      <S.Thanks>{C.thanks}</S.Thanks>
      <S.Asked>{content.question}</S.Asked>
      {results ? <Results {...{ content, mine, results }} /> : <Picked {...{ content, mine }} />}
      {why === null ? null : <S.Quiet>{why}</S.Quiet>}
      <S.Buttons>
        <Button variant="secondary" onClick={onChange}>
          {C.change}
        </Button>
      </S.Buttons>
    </S.Form>
  );
}
