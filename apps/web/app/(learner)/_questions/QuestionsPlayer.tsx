'use client';

import type { LaunchResponse, MyQuestions } from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import type { FormEvent, JSX } from 'react';
import { useLessonFrame } from '../_course/look';
import { NotOpen } from '../_course/NotOpen';
import { FrameTitle, Sheet } from '../_course/PagePlayer.styles';
import type { PlayerProps } from '../_course/players';
import { useArrival } from '../_course/use-arrival';
import { Stage } from '../_course/Video.styles';
import { AnswerSaid } from './AnswerSaid';
import { aboutText, countText, QUESTIONS_COPY as C, resultText, TROUBLE, UNREAD } from './copy';
import { Heading } from './Heading';
import { Question } from './Question';
import * as S from './styles';
import { useQuestions, type Questions } from './use-questions';

const isOfQuestions = ({ content }: LaunchResponse): true | undefined =>
  content.kind === 'questions' ? true : undefined;

function headingOf({ last, count }: MyQuestions): string {
  if (last === null) {
    return countText(count);
  }
  return last.passed ? C.passed : C.notPassed;
}

/** What there is to say besides the score. */
function restOf(mine: MyQuestions): string | null {
  if (mine.canBegin) {
    return aboutText(mine);
  }
  if (mine.last === null) {
    return C.done;
  }
  return mine.last.passed ? null : C.noTries;
}

interface BetweenProps {
  work: Questions;
  mine: MyQuestions;
}

/** Before the first question, and after the last one. */
function Between({ work, mine }: BetweenProps): JSX.Element {
  const { trouble, isBusy, begin } = work;
  const { last } = mine;
  const rest = restOf(mine);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    begin();
  };
  return (
    <S.Part noValidate onSubmit={submit}>
      <Heading>{headingOf(mine)}</Heading>
      {last ? <S.Quiet>{resultText(last)}</S.Quiet> : null}
      {rest ? <S.Quiet>{rest}</S.Quiet> : null}
      <div role="alert">{trouble ? <S.Problem>{TROUBLE[trouble]}</S.Problem> : null}</div>
      {mine.canBegin ? (
        <Button type="submit" size="lg" loading={isBusy} busyLabel={C.starting}>
          {last ? C.again : C.start}
        </Button>
      ) : null}
    </S.Part>
  );
}

interface MineProps extends Pick<PlayerProps, 'live'> {
  attemptId: string;
}

/** The one step the learner is at. */
function Mine({ live, attemptId }: MineProps): JSX.Element {
  const work = useQuestions(attemptId, live);
  const { mine, answered, read } = work;
  if (mine === undefined) {
    return <S.Quiet role="status">{C.loading}</S.Quiet>;
  }
  if (mine === null) {
    const again = (
      <Button size="sm" variant="secondary" onClick={() => void read()}>
        {C.again}
      </Button>
    );
    return (
      <Notice tone="warning" action={again}>
        {UNREAD}
      </Notice>
    );
  }
  if (answered) {
    return <AnswerSaid key={`said ${answered.asked.place}`} answered={answered} work={work} />;
  }
  const { running } = mine;
  return running ? (
    <Question key={`${running.tryId} ${running.place}`} work={work} running={running} />
  ) : (
    <Between key={mine.triesUsed} work={work} mine={mine} />
  );
}

/** A lesson of questions: one at a time, then the result. */
export function QuestionsPlayer({ live }: PlayerProps): JSX.Element {
  const { opened, failed, again } = useArrival(live, isOfQuestions);
  const isFramed = useLessonFrame() !== null;
  const attemptId = live.course.attempt?.attemptId;
  if (opened === null || attemptId === undefined) {
    return <NotOpen what="lesson" failed={failed} again={again} />;
  }
  return (
    <Stage>
      <Sheet data-framed={isFramed || undefined}>
        {isFramed ? <FrameTitle aria-hidden="true">{live.course.course.title}</FrameTitle> : null}
        <Mine live={live} attemptId={attemptId} />
      </Sheet>
    </Stage>
  );
}
